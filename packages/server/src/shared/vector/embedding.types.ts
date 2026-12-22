export type EmbeddingPurpose = 'query' | 'document';

export interface EmbeddingDescriptor {
  provider: string;
  model: string;
  dimension: number;
  inputType: EmbeddingPurpose | 'none';
  normalized: boolean;
  version: string;
}

/** Vector space identity; inputType (document/query) is not part of the space. */
export function embeddingSpaceKey(descriptor: EmbeddingDescriptor): string {
  return [
    descriptor.provider,
    descriptor.model,
    descriptor.dimension,
    descriptor.normalized,
    descriptor.version,
  ].join('|');
}

export function embeddingSpacesMatch(
  left: EmbeddingDescriptor | null | undefined,
  right: EmbeddingDescriptor | null | undefined,
): boolean {
  if (!left || !right) return false;
  return embeddingSpaceKey(left) === embeddingSpaceKey(right);
}

export function parseEmbeddingDescriptor(
  value: unknown,
): EmbeddingDescriptor | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.provider !== 'string' ||
    typeof record.model !== 'string' ||
    typeof record.dimension !== 'number' ||
    (record.inputType !== 'document' &&
      record.inputType !== 'query' &&
      record.inputType !== 'none') ||
    typeof record.normalized !== 'boolean' ||
    typeof record.version !== 'string'
  ) {
    return null;
  }
  return record as unknown as EmbeddingDescriptor;
}
