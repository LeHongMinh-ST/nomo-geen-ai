import { describe, expect, it } from 'vitest';
import { OnnxWorkerRuntime } from '../onnx-inference.runtime.js';
import { createOnnxFixture, type OnnxFixture } from './onnx-test-fixture.js';

function inputTensor(inputSize = 32): {
  data: Float32Array;
  dims: number[];
} {
  return {
    data: new Float32Array(3 * inputSize * inputSize),
    dims: [1, 3, inputSize, inputSize],
  };
}

async function withRuntime(
  options: { maxConcurrency?: number; maxQueueSize?: number },
  run: (runtime: OnnxWorkerRuntime, fixture: OnnxFixture) => Promise<void>,
): Promise<void> {
  const fixture = createOnnxFixture({
    scores: [0.6, 0.4],
    labels: [{ profileId: 'profile-1' }, { profileId: 'profile-2' }],
    inputSize: 32,
  });
  const runtime = new OnnxWorkerRuntime({
    modelPath: fixture.modelPath,
    maxConcurrency: options.maxConcurrency ?? 1,
    maxQueueSize: options.maxQueueSize,
  });
  try {
    await runtime.whenReady();
    await run(runtime, fixture);
  } finally {
    await runtime.close();
    fixture.cleanup();
  }
}

describe('OnnxWorkerRuntime bounded queue', () => {
  it('caps the pending queue at the default maxQueueSize', async () => {
    await withRuntime({ maxConcurrency: 1 }, async (runtime) => {
      const runs = Array.from({ length: 6 }, () => {
        const tensor = inputTensor();
        return runtime.run(tensor.data, tensor.dims);
      });

      await expect(runs[5]).rejects.toThrow(/maxQueueSize=4/);
      await expect(Promise.all(runs.slice(0, 5))).resolves.toHaveLength(5);
    });
  });

  it('rejects immediately when maxQueueSize is full and keeps accepted work', async () => {
    await withRuntime(
      { maxConcurrency: 1, maxQueueSize: 1 },
      async (runtime) => {
        const first = inputTensor();
        const second = inputTensor();
        const third = inputTensor();

        const firstRun = runtime.run(first.data, first.dims);
        const secondRun = runtime.run(second.data, second.dims);
        const thirdRun = runtime.run(third.data, third.dims);

        await expect(thirdRun).rejects.toThrow(
          /Hàng đợi inference ONNX đầy \(maxQueueSize=1\)/,
        );
        await expect(Promise.all([firstRun, secondRun])).resolves.toEqual([
          expect.any(Float32Array),
          expect.any(Float32Array),
        ]);
      },
    );
  });

  it('rejects the second concurrent run when maxQueueSize is 0', async () => {
    await withRuntime(
      { maxConcurrency: 1, maxQueueSize: 0 },
      async (runtime) => {
        const first = inputTensor();
        const second = inputTensor();

        const firstRun = runtime.run(first.data, first.dims);
        const secondRun = runtime.run(second.data, second.dims);

        await expect(secondRun).rejects.toThrow(
          /Hàng đợi inference ONNX đầy \(maxQueueSize=0\)/,
        );
        await expect(firstRun).resolves.toHaveLength(2);
      },
    );
  });
});
