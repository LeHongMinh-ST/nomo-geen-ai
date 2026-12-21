import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

export interface OnnxFixtureLabel {
  profileId: string;
  observedSymptoms?: string[];
}

export interface OnnxFixtureOptions {
  scores: number[];
  labels: OnnxFixtureLabel[];
  inputSize?: number;
  outputDims?: Array<number | string>;
}

export interface OnnxFixture {
  dir: string;
  modelPath: string;
  labelsPath: string;
  modelChecksumSha256: string;
  cleanup(): void;
}

function varint(value: number): Buffer {
  const bytes: number[] = [];
  let remaining = value;
  while (remaining > 127) {
    bytes.push((remaining & 127) | 128);
    remaining = Math.floor(remaining / 128);
  }
  bytes.push(remaining);
  return Buffer.from(bytes);
}

function tag(field: number, wire: number): Buffer {
  return varint((field << 3) | wire);
}

function fieldVarint(field: number, value: number): Buffer {
  return Buffer.concat([tag(field, 0), varint(value)]);
}

function fieldString(field: number, value: string): Buffer {
  const text = Buffer.from(value, 'utf8');
  return Buffer.concat([tag(field, 2), varint(text.length), text]);
}

function fieldBytes(field: number, bytes: Buffer): Buffer {
  return Buffer.concat([tag(field, 2), varint(bytes.length), bytes]);
}

function tensorProto(name: string, dims: number[], values: number[]): Buffer {
  const raw = Buffer.alloc(values.length * 4);
  for (const [index, value] of values.entries()) {
    raw.writeFloatLE(value, index * 4);
  }
  const parts: Buffer[] = [];
  for (const dim of dims) parts.push(fieldVarint(1, dim));
  parts.push(fieldVarint(2, 1)); // FLOAT
  parts.push(fieldString(8, name));
  parts.push(fieldBytes(9, raw));
  return Buffer.concat(parts);
}

function valueInfo(name: string, dims: Array<number | string>): Buffer {
  const shape = Buffer.concat(
    dims.map((dim) =>
      fieldBytes(
        1,
        typeof dim === 'number' ? fieldVarint(1, dim) : fieldString(2, dim),
      ),
    ),
  );
  const tensorType = Buffer.concat([
    fieldVarint(1, 1), // FLOAT
    fieldBytes(2, shape),
  ]);
  return Buffer.concat([
    fieldString(1, name),
    fieldBytes(2, fieldBytes(1, tensorType)),
  ]);
}

/** Tạo model ONNX classifier tối giản: output cố định [1, C] không phụ thuộc input. */
export function buildConstantOnnxClassifier(
  scores: number[],
  inputSize = 224,
  outputDims: Array<number | string> = [1, scores.length],
): Buffer {
  const constantValue = tensorProto('scores_value', [1, scores.length], scores);
  const attribute = Buffer.concat([
    fieldString(1, 'value'),
    fieldVarint(20, 4), // AttributeProto.TENSOR
    fieldBytes(5, constantValue),
  ]);
  const node = Buffer.concat([
    fieldString(2, 'probs'),
    fieldString(3, 'const'),
    fieldString(4, 'Constant'),
    fieldBytes(5, attribute),
  ]);
  const inputName = 'input';
  const outputName = 'probs';
  const graph = Buffer.concat([
    fieldBytes(1, node),
    fieldString(2, 'tiny-classifier'),
    fieldBytes(11, valueInfo(inputName, [1, 3, inputSize, inputSize])),
    fieldBytes(12, valueInfo(outputName, outputDims)),
  ]);
  const opset = fieldVarint(2, 13);
  return Buffer.concat([
    fieldVarint(1, 7),
    fieldString(2, 'nomo-green-test'),
    fieldBytes(7, graph),
    fieldBytes(8, opset),
  ]);
}

export function createOnnxFixture(options: OnnxFixtureOptions): OnnxFixture {
  const inputSize = options.inputSize ?? 224;
  const dir = mkdtempSync(join(tmpdir(), 'nomo-onnx-fixture-'));
  const modelPath = join(dir, 'model.onnx');
  const labelsPath = join(dir, 'labels.json');
  const modelBytes = buildConstantOnnxClassifier(
    options.scores,
    inputSize,
    options.outputDims,
  );
  writeFileSync(modelPath, modelBytes);
  writeFileSync(labelsPath, JSON.stringify(options.labels), 'utf8');
  return {
    dir,
    modelPath,
    labelsPath,
    modelChecksumSha256: createHash('sha256').update(modelBytes).digest('hex'),
    cleanup() {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export async function createTestPng(width = 64, height = 64): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 120, g: 180, b: 90 },
    },
  })
    .png()
    .toBuffer();
}

export async function createTestJpeg(width = 64, height = 64): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 200, g: 120, b: 60 },
    },
  })
    .jpeg()
    .toBuffer();
}
