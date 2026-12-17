export type EmbeddingPurpose = 'query' | 'document';

export interface EmbeddingDescriptor {
  provider: string;
  model: string;
  dimension: number;
  inputType: EmbeddingPurpose | 'none';
  normalized: boolean;
  version: string;
}
