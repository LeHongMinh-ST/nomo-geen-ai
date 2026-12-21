import { Inject, Injectable } from '@nestjs/common';
import type {
  KnowledgeStatus,
  PestDiseaseProfile,
  ProductionDomain,
} from '@prisma/client';
import {
  badRequest,
  forbidden,
  notFound,
} from '../../../shared/errors/domain-error.js';
import { assertSources } from '../domain/knowledge.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../domain/knowledge.repository.js';

export interface CreatePestDiseaseProfileInput {
  knowledgeItemId?: string;
  knowledgeVersion?: number;
  domain?: ProductionDomain;
  speciesIds: string[];
  commonName: string;
  scientificName?: string;
  symptomTags: string[];
  severity: string;
  spreadRisk: string;
  ipmSteps: unknown[];
  sources: unknown[];
  scope: Record<string, unknown>;
}

@Injectable()
export class PestDiseaseService {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
  ) {}

  async createProfile(authorId: string, input: CreatePestDiseaseProfileInput) {
    const sources = assertSources(input.sources);
    if (!input.commonName.trim() || input.speciesIds.length === 0) {
      throw badRequest(
        'INVALID_PEST_PROFILE',
        'Hồ sơ dịch hại cần tên bệnh và ít nhất một loài.',
      );
    }
    const knowledgeItemId = input.knowledgeItemId?.trim() || null;
    let knowledgeVersion = input.knowledgeVersion;
    if (!knowledgeItemId && knowledgeVersion !== undefined) {
      throw badRequest(
        'KNOWLEDGE_ITEM_REQUIRED',
        'Cần knowledgeItemId khi khai báo knowledgeVersion.',
      );
    }
    if (knowledgeItemId) {
      const item = await this.repo.findItemById(knowledgeItemId);
      if (!item) {
        throw notFound(
          'KNOWLEDGE_ITEM_NOT_FOUND',
          'Không tìm thấy mục tri thức để liên kết.',
        );
      }
      if (item.kind !== 'PEST_DISEASE') {
        throw badRequest(
          'KNOWLEDGE_ITEM_KIND_MISMATCH',
          'Hồ sơ dịch hại chỉ liên kết được KnowledgeItem loại PEST_DISEASE.',
        );
      }
      if (knowledgeVersion !== undefined && knowledgeVersion !== item.version) {
        throw badRequest(
          'KNOWLEDGE_VERSION_MISMATCH',
          'Phiên bản tri thức không khớp mục tri thức hiện tại.',
          { currentVersion: item.version },
        );
      }
      knowledgeVersion = item.version;
    }
    return this.repo.createProfile({
      ...input,
      domain: input.domain ?? 'CROP',
      knowledgeItemId,
      knowledgeVersion: knowledgeVersion ?? null,
      commonName: input.commonName.trim(),
      sources,
      authorId,
    });
  }

  async approveProfile(
    reviewerId: string,
    id: string,
  ): Promise<PestDiseaseProfile> {
    const profile = await this.repo.findProfileById(id);
    if (!profile) {
      throw notFound(
        'PEST_PROFILE_NOT_FOUND',
        'Không tìm thấy hồ sơ dịch hại.',
      );
    }
    if (profile.authorId === reviewerId) {
      throw forbidden(
        'SELF_APPROVAL_FORBIDDEN',
        'Người duyệt phải khác người tạo hồ sơ.',
      );
    }
    if (profile.status === 'APPROVED') {
      throw badRequest('PEST_PROFILE_ALREADY_APPROVED', 'Hồ sơ đã được duyệt.');
    }
    assertSources(profile.sources);
    return this.repo.approveProfile(id, reviewerId);
  }

  listProfiles(status?: KnowledgeStatus) {
    return this.repo.listProfiles(status);
  }

  listApprovedProfiles() {
    return this.repo.findApprovedProfiles();
  }

  async getProfile(id: string) {
    const profile = await this.repo.findProfileById(id);
    if (!profile) {
      throw notFound(
        'PEST_PROFILE_NOT_FOUND',
        'Không tìm thấy hồ sơ dịch hại.',
      );
    }
    return profile;
  }
}
