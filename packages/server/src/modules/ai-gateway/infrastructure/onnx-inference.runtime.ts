import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';

export const DEFAULT_ONNX_MAX_QUEUE_SIZE = 4;

export type OnnxTensorDim = number | string | null;

export interface OnnxModelInfo {
  inputName: string;
  outputName: string;
  inputDims: OnnxTensorDim[];
  outputDims: OnnxTensorDim[];
}

export interface OnnxInferenceRuntime {
  whenReady(): Promise<OnnxModelInfo>;
  run(input: Float32Array, dims: number[]): Promise<Float32Array>;
  close(): Promise<void>;
}

export class OnnxRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OnnxRuntimeError';
  }
}

interface OnnxRuntimeOptions {
  modelPath: string;
  maxConcurrency?: number;
  maxQueueSize?: number;
}

type WorkerMessage =
  | { type: 'ready'; info: OnnxModelInfo }
  | { type: 'error'; error: string }
  | {
      type: 'result';
      id: number;
      buffer?: ArrayBuffer;
      length?: number;
      error?: string;
    };

interface PendingRun {
  id: number;
  buffer: ArrayBuffer;
  length: number;
  dims: number[];
  resolve: (data: Float32Array) => void;
  reject: (error: Error) => void;
}

// Eval worker tránh phụ thuộc đường dẫn file .js/.ts khi chạy dev (tsx/vitest) và dist.
const WORKER_SOURCE = `
import { parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';

const require = createRequire(workerData.ortPath);
const ort = require(workerData.ortPath);

function shapeOf(metadata) {
  if (!metadata || !Array.isArray(metadata.shape)) return [];
  return metadata.shape.map((dim) => (typeof dim === 'bigint' ? Number(dim) : dim));
}

try {
  const session = await ort.InferenceSession.create(workerData.modelPath);
  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  if (!inputName || !outputName) {
    throw new Error('Model ONNX thiếu input hoặc output.');
  }
  const inputMeta = Array.isArray(session.inputMetadata)
    ? session.inputMetadata.find((item) => item && item.name === inputName) ??
      session.inputMetadata[0]
    : undefined;
  const outputMeta = Array.isArray(session.outputMetadata)
    ? session.outputMetadata.find((item) => item && item.name === outputName) ??
      session.outputMetadata[0]
    : undefined;
  parentPort.postMessage({
    type: 'ready',
    info: {
      inputName,
      outputName,
      inputDims: shapeOf(inputMeta),
      outputDims: shapeOf(outputMeta),
    },
  });
  parentPort.on('message', async (message) => {
    if (!message || message.type !== 'run') return;
    try {
      const input = new Float32Array(message.buffer, 0, message.length);
      const tensor = new ort.Tensor('float32', input, message.dims);
      const outputs = await session.run({ [inputName]: tensor });
      const output = outputs[outputName];
      if (!output) throw new Error('Thiếu output ' + outputName);
      const copy = new Float32Array(output.data.length);
      copy.set(output.data);
      parentPort.postMessage(
        { type: 'result', id: message.id, buffer: copy.buffer, length: copy.length },
        [copy.buffer],
      );
    } catch (error) {
      parentPort.postMessage({
        type: 'result',
        id: message.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
} catch (error) {
  parentPort.postMessage({
    type: 'error',
    error: error instanceof Error ? error.message : String(error),
  });
}
`;

/**
 * Chạy `onnxruntime-node` trong worker thread và giới hạn số inference đồng thời
 * bằng `maxConcurrency` và hàng đợi chờ tối đa `maxQueueSize`; khi đầy thì reject
 * ngay (router có thể retry/fallback) để không chặn event loop của Nest.
 */
export class OnnxWorkerRuntime implements OnnxInferenceRuntime {
  private readonly worker: Worker;
  private readonly maxConcurrency: number;
  private readonly maxQueueSize: number;
  private readonly readyPromise: Promise<OnnxModelInfo>;
  private readonly queue: PendingRun[] = [];
  private readonly inFlight = new Map<number, PendingRun>();
  private resolveReady!: (info: OnnxModelInfo) => void;
  private rejectReady!: (error: Error) => void;
  private state: 'pending' | 'ready' | 'failed' = 'pending';
  private failure: Error | undefined;
  private active = 0;
  private nextId = 1;
  private closed = false;

  constructor(options: OnnxRuntimeOptions) {
    this.maxConcurrency = Math.max(1, Math.floor(options.maxConcurrency ?? 1));
    this.maxQueueSize = Math.max(
      0,
      Math.floor(options.maxQueueSize ?? DEFAULT_ONNX_MAX_QUEUE_SIZE),
    );
    const require = createRequire(import.meta.url);
    const ortPath = require.resolve('onnxruntime-node');
    this.readyPromise = new Promise<OnnxModelInfo>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    // Model load lỗi được xử lý qua whenReady(); tránh unhandled rejection khi chưa await.
    this.readyPromise.catch(() => undefined);
    this.worker = new Worker(WORKER_SOURCE, {
      eval: true,
      workerData: { modelPath: options.modelPath, ortPath },
    });
    this.worker.on('message', (message: WorkerMessage) => {
      this.handleMessage(message);
    });
    this.worker.on('error', (error) => {
      this.fail(
        new OnnxRuntimeError(
          `Worker ONNX lỗi: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    });
    this.worker.on('exit', (code) => {
      if (this.closed || this.state === 'failed') return;
      this.fail(new OnnxRuntimeError(`Worker ONNX thoát với code ${code}.`));
    });
  }

  whenReady(): Promise<OnnxModelInfo> {
    return this.readyPromise;
  }

  run(input: Float32Array, dims: number[]): Promise<Float32Array> {
    if (this.closed) {
      return Promise.reject(new OnnxRuntimeError('ONNX runtime đã đóng.'));
    }
    if (this.state === 'failed') {
      return Promise.reject(
        this.failure ?? new OnnxRuntimeError('Model ONNX không khả dụng.'),
      );
    }
    if (this.state === 'pending') {
      return this.readyPromise.then(() => this.run(input, dims));
    }
    if (
      this.active >= this.maxConcurrency &&
      this.queue.length >= this.maxQueueSize
    ) {
      return Promise.reject(
        new OnnxRuntimeError(
          `Hàng đợi inference ONNX đầy (maxQueueSize=${this.maxQueueSize}).`,
        ),
      );
    }
    const copy =
      input.buffer instanceof ArrayBuffer &&
      input.byteOffset === 0 &&
      input.byteLength === input.buffer.byteLength
        ? input
        : input.slice();
    return new Promise<Float32Array>((resolve, reject) => {
      this.queue.push({
        id: this.nextId,
        buffer: copy.buffer as ArrayBuffer,
        length: copy.length,
        dims,
        resolve,
        reject,
      });
      this.nextId += 1;
      this.drain();
    });
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const error = new OnnxRuntimeError('ONNX runtime đã đóng.');
    this.state = 'failed';
    this.failure = error;
    this.rejectReady(error);
    this.rejectPending(error);
    await this.worker.terminate();
  }

  private handleMessage(message: WorkerMessage): void {
    if (message.type === 'ready') {
      if (this.state !== 'pending') return;
      this.state = 'ready';
      this.resolveReady(message.info);
      this.drain();
      return;
    }
    if (message.type === 'error') {
      this.fail(new OnnxRuntimeError(message.error));
      return;
    }
    const item = this.inFlight.get(message.id);
    if (!item) return;
    this.inFlight.delete(message.id);
    this.active = Math.max(0, this.active - 1);
    if (message.error !== undefined) {
      item.reject(new OnnxRuntimeError(message.error));
    } else if (message.buffer && message.length !== undefined) {
      item.resolve(new Float32Array(message.buffer, 0, message.length));
    } else {
      item.reject(
        new OnnxRuntimeError('Worker ONNX trả kết quả không hợp lệ.'),
      );
    }
    this.drain();
  }

  private drain(): void {
    if (this.closed || this.state !== 'ready') return;
    while (this.active < this.maxConcurrency && this.queue.length > 0) {
      const item = this.queue.shift();
      if (!item) break;
      this.active += 1;
      this.inFlight.set(item.id, item);
      try {
        this.worker.postMessage(
          {
            type: 'run',
            id: item.id,
            buffer: item.buffer,
            length: item.length,
            dims: item.dims,
          },
          [item.buffer],
        );
      } catch (error) {
        this.inFlight.delete(item.id);
        this.active -= 1;
        item.reject(
          new OnnxRuntimeError(
            `Không gửi được inference tới worker ONNX: ${
              error instanceof Error ? error.message : String(error)
            }`,
          ),
        );
      }
    }
  }

  private fail(error: Error): void {
    if (this.state === 'failed') return;
    this.state = 'failed';
    this.failure = error;
    this.rejectReady(error);
    this.rejectPending(error);
    void this.worker.terminate();
  }

  private rejectPending(error: Error): void {
    const pending = [...this.queue, ...this.inFlight.values()];
    this.queue.length = 0;
    this.inFlight.clear();
    this.active = 0;
    for (const item of pending) item.reject(error);
  }
}
