import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';
import {
  HOUSEHOLD_PROFILE_MAX_CHIPS,
  HOUSEHOLD_PROFILE_QUESTION_TEMPLATES,
} from '../../../shared/household/household-profile.js';
import { addDaysToDateString } from '../../../shared/time/vietnam-time.js';
import type { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import type { FarmRecordsService } from '../../farm-records/application/farm-records.service.js';
import type { ProductCatalogService } from '../../knowledge/application/product-catalog.service.js';
import type {
  ReferenceCatalogService,
  SpeciesCandidate,
} from '../../knowledge/application/reference-catalog.service.js';
import { careTaskLinkOptions } from './capture-care-task-link.js';
import { openTaskOptions } from './drafting/capture-edit-draft.js';
import type { AskedAbout } from './drafting/capture-harvest-draft.js';
import { askedAbout } from './drafting/capture-prompts.js';
import { asRecord } from './drafting/capture-support.js';

/** Prompt chips for a missing capture slot, built from household data. */
export class CapturePromptOptions {
  constructor(
    private readonly catalog: ReferenceCatalogService,
    private readonly carePlanning: CarePlanningService,
    private readonly products: ProductCatalogService,
    private readonly records: FarmRecordsService,
  ) {}

  async loadUnits(householdId: string) {
    const units = await this.records.listUnits(householdId);
    return units.map((unit) => ({
      id: unit.id,
      speciesLabel: unit.speciesLabel,
      siteId: unit.siteId,
      domain: unit.domain,
      status: unit.status,
      site: {
        id: unit.site.id,
        name: unit.site.name,
        type: unit.site.type,
      },
    }));
  }

  async askedAbout(
    householdId: string,
    drafts: CaptureDraftInput[],
    slot = '',
  ): Promise<AskedAbout> {
    return askedAbout(drafts, slot, () => this.loadUnits(householdId));
  }

  /** A reply about something else keeps suggesting from the first sentence. */
  async suggestSpecies(drafts: CaptureDraftInput[], text: string) {
    const note = drafts
      .map((draft) => asRecord(draft.payload.body).note)
      .find((value) => typeof value === 'string');
    const named = await this.catalog.resolveSpeciesText(text);
    const said = named.length === 0 && typeof note === 'string' ? note : text;
    return this.catalog.suggestSpecies(said, HOUSEHOLD_PROFILE_MAX_CHIPS);
  }

  async forMissing(
    householdId: string,
    missing: string[],
    excludeUnitId?: string,
    speciesHints: SpeciesCandidate[] = [],
    provinceHint?: string,
    drafts: CaptureDraftInput[] = [],
  ): Promise<Array<{ value: string; label: string }>> {
    const first = missing[0];
    if (first === 'careTaskLink') {
      return careTaskLinkOptions(drafts, this.carePlanning.todayDate());
    }
    const templateOptions = (
      key: keyof typeof HOUSEHOLD_PROFILE_QUESTION_TEMPLATES,
    ) =>
      HOUSEHOLD_PROFILE_QUESTION_TEMPLATES[key].chips.map((chip) => ({
        value: chip.value,
        label: chip.label,
      }));
    const locationOptions = async () => {
      const provinceCode = provinceHint?.trim().toUpperCase();
      if (!provinceCode) return [];
      const [communes, provinces] = await Promise.all([
        this.catalog.list('COMMUNE'),
        this.catalog.list('PROVINCE'),
      ]);
      const provinceNames = new Map(
        provinces.map((entry) => [entry.code ?? '', entry.name]),
      );
      return communes
        .filter(
          (entry) =>
            (entry.parentCode ?? '').trim().toUpperCase() === provinceCode,
        )
        .slice(0, HOUSEHOLD_PROFILE_MAX_CHIPS)
        .map((entry) => ({
          value: `${entry.parentCode ?? ''}|${entry.code ?? ''}`,
          label: `${entry.name}${entry.parentCode && provinceNames.get(entry.parentCode) ? `, ${provinceNames.get(entry.parentCode)}` : ''}`,
        }));
    };
    if (first === 'householdLocation') {
      return locationOptions();
    }
    if (first === 'productionScale') return templateOptions('productionScale');
    if (first === 'productionStart') return templateOptions('productionStart');
    if (first === 'goals') return templateOptions('goals');
    if (first === 'sensitiveGroups') return templateOptions('sensitiveGroups');
    if (first === 'householdProfileUpdate') {
      return templateOptions('householdProfileUpdate');
    }
    if (first === 'displayName') return [];
    if (first === 'careTask') {
      return openTaskOptions(
        await this.carePlanning.listOpenTasks(householdId),
      );
    }
    if (first === 'dueDate') {
      const today = this.carePlanning.todayDate();
      return [
        ['Ngày mai', 1],
        ['Ngày kia', 2],
        ['Tuần sau', 7],
      ].map(([label, days]) => ({
        value: addDaysToDateString(today, Number(days)),
        label: String(label),
      }));
    }
    if (first === 'species' || missing.includes('species')) {
      const species = await this.catalog.listSpecies(false);
      const ordered = new Map<string, string>();
      for (const item of [...speciesHints, ...species]) {
        if (!ordered.has(item.speciesId))
          ordered.set(item.speciesId, item.name);
      }
      return [...ordered.entries()]
        .slice(0, HOUSEHOLD_PROFILE_MAX_CHIPS)
        .map(([value, label]) => ({ value, label }));
    }
    if (missing.includes('householdLocation')) {
      return locationOptions();
    }
    if (missing.includes('target')) {
      const units = await this.loadUnits(householdId);
      return units.slice(0, 5).map((item) => ({
        value: item.id,
        label: `${item.speciesLabel} - ${item.site.name}`,
      }));
    }
    if (missing.includes('template')) {
      const units = (await this.loadUnits(householdId)).filter(
        (item) => item.id !== excludeUnitId,
      );
      return units.slice(0, 5).map((item) => ({
        value: item.id,
        label: `${item.speciesLabel} - ${item.site.name}`,
      }));
    }
    if (missing.includes('product')) {
      const products = await this.products.listApprovedProducts();
      const latest = new Map<string, (typeof products)[number]>();
      for (const product of products) {
        if (!latest.has(product.productKey)) {
          latest.set(product.productKey, product);
        }
      }
      return [...latest.values()].slice(0, 5).map((product) => ({
        value: product.productKey,
        label: product.name,
      }));
    }
    return [];
  }
}
