import { badRequest } from '../errors/domain-error.js';

export function assertValidVector(
  value: unknown,
  expectedDimension?: number,
  field = 'vector',
): number[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw badRequest(
      'INVALID_EMBEDDING_VECTOR',
      `${field} phải là mảng số không rỗng.`,
    );
  }
  if (expectedDimension !== undefined && value.length !== expectedDimension) {
    throw badRequest(
      'EMBEDDING_SPACE_MISMATCH',
      `${field} có ${value.length} chiều, yêu cầu ${expectedDimension} chiều.`,
    );
  }
  const vector: number[] = [];
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isFinite(item)) {
      throw badRequest(
        'INVALID_EMBEDDING_VECTOR',
        `${field} chứa giá trị không hợp lệ.`,
      );
    }
    vector.push(item);
  }
  return vector;
}

export function normalizeVector(values: number[]): number[] {
  const vector = assertValidVector(values);
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (!Number.isFinite(norm) || norm === 0) {
    throw badRequest(
      'ZERO_EMBEDDING_VECTOR',
      'Vector embedding có norm bằng 0.',
    );
  }
  return vector.map((value) => value / norm);
}

export function formatVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw badRequest('EMBEDDING_SPACE_MISMATCH', 'Hai vector khác số chiều.');
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    dot += left * right;
    normA += left * left;
    normB += right * right;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / Math.sqrt(normA * normB);
}
