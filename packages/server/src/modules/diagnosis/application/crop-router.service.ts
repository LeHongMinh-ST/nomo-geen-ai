import { Injectable } from '@nestjs/common';
import type { DiagnosisDomain } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';

export type CropRouteSource =
  'REQUEST' | 'UNIT' | 'CONVERSATION' | 'HOUSEHOLD' | 'VISION' | 'UNRESOLVED';

export interface CropRouterInput {
  householdId: string;
  requestedDomain?: DiagnosisDomain | null;
  requestedSpeciesId?: string | null;
  unitId?: string | null;
  unitDomain?: DiagnosisDomain | null;
  unitSpeciesId?: string | null;
  conversationContext?: Record<string, unknown> | null;
}

export interface CropRouteDecision {
  speciesId: string | null;
  source: CropRouteSource;
  domain: DiagnosisDomain;
}

/**
 * Temporary crop router: resolves species from explicit request, unit,
 * conversation context, or a single unambiguous household crop. When all
 * context is absent/ambiguous it stays UNRESOLVED and the current vision model
 * identifies the disease across the domain catalog; the handler then infers
 * species from the winning profile without changing the model.
 */
@Injectable()
export class CropRouterService {
  constructor(private readonly prisma: PrismaService) {}

  domainOfSpecies(
    speciesId: string | null | undefined,
  ): DiagnosisDomain | null {
    if (!speciesId) return null;
    if (speciesId.startsWith('LIVESTOCK_')) return 'LIVESTOCK';
    if (speciesId.startsWith('AQUA_')) return 'AQUA';
    if (speciesId.startsWith('CROP_')) return 'CROP';
    return null;
  }

  subjectRefForRoute(
    decision: Pick<CropRouteDecision, 'speciesId' | 'source'>,
  ): Record<string, unknown> {
    return {
      ...(decision.speciesId ? { speciesId: decision.speciesId } : {}),
      cropRouting: { source: decision.source },
    };
  }

  async resolve(input: CropRouterInput): Promise<CropRouteDecision> {
    const requested = this.nonEmptySpeciesId(input.requestedSpeciesId);
    if (requested) {
      return {
        speciesId: requested,
        source: 'REQUEST',
        domain: this.domainForKnownSpecies(input, requested),
      };
    }

    const unitSpecies = this.nonEmptySpeciesId(input.unitSpeciesId);
    if (unitSpecies) {
      return {
        speciesId: unitSpecies,
        source: 'UNIT',
        domain: this.domainForKnownSpecies(input, unitSpecies),
      };
    }

    const conversationSpecies = this.speciesIdFromContext(
      input.conversationContext,
    );
    if (
      conversationSpecies &&
      this.isCompatibleSpecies(input, conversationSpecies)
    ) {
      return {
        speciesId: conversationSpecies,
        source: 'CONVERSATION',
        domain: this.domainForKnownSpecies(input, conversationSpecies),
      };
    }

    // A selected unit without species should stay unresolved instead of
    // borrowing a species from another household unit.
    if (!input.unitId) {
      const household = await this.resolveHousehold(input);
      if (household) return household;
    }

    return {
      speciesId: null,
      source: 'UNRESOLVED',
      domain: input.requestedDomain ?? input.unitDomain ?? 'CROP',
    };
  }

  private nonEmptySpeciesId(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private speciesIdFromContext(value: unknown): string | null {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return null;
    }
    return this.nonEmptySpeciesId((value as Record<string, unknown>).speciesId);
  }

  private domainForKnownSpecies(
    input: CropRouterInput,
    speciesId: string,
  ): DiagnosisDomain {
    return (
      input.requestedDomain ??
      input.unitDomain ??
      this.domainOfSpecies(speciesId) ??
      'CROP'
    );
  }

  private isCompatibleSpecies(
    input: CropRouterInput,
    speciesId: string,
  ): boolean {
    const speciesDomain = this.domainOfSpecies(speciesId);
    if (!speciesDomain) return false;
    if (input.requestedDomain && speciesDomain !== input.requestedDomain) {
      return false;
    }
    if (input.unitDomain && speciesDomain !== input.unitDomain) return false;
    return true;
  }

  private async resolveHousehold(
    input: CropRouterInput,
  ): Promise<CropRouteDecision | null> {
    const units = await this.prisma.productionUnit.findMany({
      where: {
        status: 'ACTIVE',
        site: { farm: { householdId: input.householdId } },
      },
      select: { speciesId: true, domain: true },
    });
    const scoped = units.filter((unit) => {
      if (input.requestedDomain && unit.domain !== input.requestedDomain) {
        return false;
      }
      if (input.unitDomain && unit.domain !== input.unitDomain) return false;
      return true;
    });
    if (scoped.length === 0) return null;

    const routed = new Map<string, DiagnosisDomain>();
    for (const unit of scoped) {
      const speciesId = this.nonEmptySpeciesId(unit.speciesId);
      if (!speciesId) return null;
      if (this.domainOfSpecies(speciesId) !== unit.domain) return null;
      routed.set(speciesId, unit.domain);
    }
    if (routed.size !== 1) return null;

    const [speciesId, unitDomain] = routed.entries().next().value as [
      string,
      DiagnosisDomain,
    ];
    return {
      speciesId,
      source: 'HOUSEHOLD',
      domain: input.requestedDomain ?? input.unitDomain ?? unitDomain ?? 'CROP',
    };
  }
}
