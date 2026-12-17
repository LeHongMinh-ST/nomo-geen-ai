import { Inject, Injectable } from '@nestjs/common';
import type { KnowledgeStatus, PestDiseaseProfile } from '@prisma/client';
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

  createProfile(authorId: string, input: CreatePestDiseaseProfileInput) {
    const sources = assertSources(input.sources);
    if (!input.commonName.trim() || input.speciesIds.length === 0) {
      throw badRequest(
        'INVALID_PEST_PROFILE',
        'Hồ sơ dịch hại cần tên bệnh và ít nhất một loài.',
      );
    }
    return this.repo.createProfile({
      ...input,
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
