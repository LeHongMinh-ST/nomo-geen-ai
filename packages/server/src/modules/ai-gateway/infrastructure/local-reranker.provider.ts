import { Injectable } from '@nestjs/common';
import { normalizeText } from '../../../shared/utils/text.util.js';
import type {
  RerankerPort,
  RerankInput,
  RerankResult,
} from '../domain/ai.ports.js';

@Injectable()
export class LocalRerankerProvider implements RerankerPort {
  async rerank(input: RerankInput): Promise<RerankResult> {
    const queryTokens = new Set(
      normalizeText(input.query)
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length >= 2),
    );
    const indexed = input.documents.map((document, index) => {
      const tokens = new Set(
        normalizeText(document)
          .split(/[^a-z0-9]+/)
          .filter((token) => token.length >= 2),
      );
      let hits = 0;
      for (const token of queryTokens) {
        if (tokens.has(token)) hits += 1;
      }
      return {
        index,
        score: queryTokens.size > 0 ? hits / queryTokens.size : 0,
      };
    });
    const sorted = [...indexed].sort(
      (left, right) => right.score - left.score || left.index - right.index,
    );
    const limit = input.topK ?? sorted.length;
    return {
      scores: indexed.map((item) => item.score),
      indices: sorted.slice(0, limit).map((item) => item.index),
      provider: 'local-reranker',
      modelVersion: 'local-overlap-v1',
    };
  }
}
