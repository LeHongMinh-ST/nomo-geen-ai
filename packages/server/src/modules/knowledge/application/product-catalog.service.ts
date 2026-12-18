import { Inject, Injectable } from '@nestjs/common';
import type { StandardsCriteria } from '@prisma/client';
import { normalizeText } from '../../../shared/utils/text.util.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
  type ProductWithUses,
} from '../domain/knowledge.repository.js';

@Injectable()
export class ProductCatalogService {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
  ) {}

  findProductByKey(
    productKey: string,
    version?: number,
  ): Promise<ProductWithUses | null> {
    return this.repo.findProductByKey(productKey, version);
  }

  async listApprovedProducts() {
    return this.repo.listApprovedProducts();
  }

  async findApprovedProductByText(
    text: string,
  ): Promise<ProductWithUses | null> {
    const normalized = normalizeText(text);
    if (!normalized) return null;
    const products = await this.repo.listApprovedProducts();
    const matches = products.filter((product) => {
      const name = normalizeText(product.name);
      const key = normalizeText(product.productKey.replace(/_/g, ' '));
      const rawKey = normalizeText(product.productKey);
      return (
        (name.length >= 3 && normalized.includes(name)) ||
        (key.length >= 3 && normalized.includes(key)) ||
        (rawKey.length >= 3 && normalized.includes(rawKey))
      );
    });
    const latestByKey = new Map<string, (typeof matches)[number]>();
    for (const product of matches) {
      if (!latestByKey.has(product.productKey)) {
        latestByKey.set(product.productKey, product);
      }
    }
    const candidates = [...latestByKey.values()];
    if (candidates.length !== 1) return null;
    const found = candidates[0];
    if (!found) return null;
    return this.repo.findProductById(found.id);
  }

  findStandardsCriteria(
    key: string,
    version?: number,
  ): Promise<StandardsCriteria | null> {
    return this.repo.findStandardsCriteria(key, version);
  }
}
