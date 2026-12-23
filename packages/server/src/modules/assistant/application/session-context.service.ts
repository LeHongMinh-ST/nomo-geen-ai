import { Inject, Injectable } from '@nestjs/common';
import type { DiagnosisFocus } from '../../advisory/application/advisory.service.js';
import {
  ADVISORY_REPOSITORY,
  type AdvisoryRepository,
} from '../../advisory/domain/advisory.repository.js';
import {
  DIAGNOSIS_HEALTH_READ_PORT,
  type DiagnosisHealthReadPort,
} from '../../diagnosis/domain/diagnosis-health.port.js';
import { PestDiseaseService } from '../../knowledge/application/pest-disease.service.js';
import { ReferenceCatalogService } from '../../knowledge/application/reference-catalog.service.js';
import type { IpmStep } from '../../knowledge/domain/knowledge.js';
import {
  mentionsEveryWord,
  mentionsPhrase,
} from '../../knowledge/domain/species-matcher.js';
import type {
  ResolvedFollowUp,
  SessionContext,
  SessionDiagnosis,
} from '../domain/follow-up.js';

/** What the current conversation has been about: its turns and its photos. */
@Injectable()
export class SessionContextService {
  constructor(
    @Inject(ADVISORY_REPOSITORY)
    private readonly repo: AdvisoryRepository,
    @Inject(DIAGNOSIS_HEALTH_READ_PORT)
    private readonly diagnoses: DiagnosisHealthReadPort,
    private readonly profiles: PestDiseaseService,
    private readonly catalog: ReferenceCatalogService,
  ) {}

  async load(
    householdId: string,
    conversationId: string,
  ): Promise<SessionContext> {
    const [messages, cases] = await Promise.all([
      this.repo.listMessages(conversationId),
      this.diagnoses.listConversationCases(householdId, conversationId),
    ]);
    return { messages, diagnoses: cases };
  }

  /** Approved items about a disease the question names, longest name first. */
  async knowledgeNamedIn(question: string): Promise<string[]> {
    return (await this.profiles.listApprovedProfiles())
      .filter((profile) => {
        const name = profile.commonName.replace(/^bệnh\s+/iu, '');
        return (
          mentionsPhrase(question, name) ||
          // "Lúa bị đạo ôn" is "Đạo ôn lúa"; two words are too few to reorder
          // ("cây hồng bị nấm" is not "nấm hồng").
          (name.trim().split(/\s+/).length > 2 &&
            mentionsEveryWord(question, name))
        );
      })
      .sort((left, right) => right.commonName.length - left.commonName.length)
      .flatMap((profile) => profile.knowledgeItemId ?? []);
  }

  /**
   * Approved guidance behind a photo result plus the species it is asked for.
   * `needsSpecies` is set when neither the photo, the profile nor the user says
   * which crop/animal this is.
   */
  async focus(
    diagnosis: SessionDiagnosis,
    followUp: ResolvedFollowUp,
  ): Promise<{ focus: DiagnosisFocus; needsSpecies: boolean; domain: string }> {
    const label = diagnosis.label ?? '';
    const profile = (await this.profiles.listApprovedProfiles()).find(
      (item) => item.id === diagnosis.profileId,
    );
    const covered = asStrings(profile?.speciesIds);
    // The disease name may contain a crop or look like one ("đạo ôn lúa").
    const rest = followUp.question.replace(label, ' ');
    const asked = await this.catalog.resolveQuestionSpecies(rest);
    const named = [...asked.speciesIds, ...asked.groupSpeciesIds];
    let speciesIds: string[] = [];
    let known = true;
    if (named.length > 0) speciesIds = named;
    else if (followUp.crop) {
      const reply = await this.catalog.resolveQuestionSpecies(followUp.crop);
      speciesIds = [...reply.speciesIds, ...reply.groupSpeciesIds];
    } else if (followUp.crop === undefined && !asked.unknownSpecies) {
      if (diagnosis.speciesId) speciesIds = [diagnosis.speciesId];
      else if (covered.length === 1) speciesIds = covered;
      else known = false;
    }
    return {
      needsSpecies: !known,
      domain: profile?.domain ?? 'CROP',
      focus: {
        label,
        confidence: diagnosis.confidence ?? 0,
        speciesIds,
        ...(followUp.crop ? { cropName: followUp.crop } : {}),
        coveredSpeciesIds: covered,
        ...(profile?.knowledgeItemId
          ? { knowledgeItemId: profile.knowledgeItemId }
          : {}),
        nonChemicalSteps: nonChemicalSteps(profile?.ipmSteps),
      },
    };
  }
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function nonChemicalSteps(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return (value as Partial<IpmStep>[])
    .filter((step) => step?.kind !== 'CHEMICAL' && step?.instruction)
    .sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
    .map((step) => String(step.instruction));
}
