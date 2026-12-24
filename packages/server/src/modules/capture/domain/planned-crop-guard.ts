import type {
  ExtractedIntent,
  IntentExtractionResult,
} from '../../../platform/ai-gateway/domain/ai.ports.js';
import {
  hasQuestionCue,
  normalizeText,
} from '../../../shared/text/text.util.js';
import { SPECIES_SEED } from '../../knowledge/domain/species-catalog.js';
import { matchSpecies } from '../../knowledge/domain/species-matcher.js';
import {
  declaresGarden,
  isPlantingPlan,
  reportsPlanted,
} from './planned-crop.js';

const CATALOG = SPECIES_SEED.map((species) => ({
  ...species,
  isGeneric: species.isGeneric ?? false,
}));
const PROFILE_INTENTS = [
  'declare_farm_profile',
  'update_farm_profile',
  'onboarding_conversation',
  'update_household_profile',
];

const WANT_ANIMAL = /\b(?:muon|dinh|du dinh|du kien|sap|se|chuan bi)\b/;
const RAISE_ANIMAL = /\b(?:nuoi|chan nuoi|tha)\b/;
const ANIMAL_GROUP = /\b(?:dan|bay|con|cap|chuong|ao|be)\b/;
const PURCHASE_OR_SALE =
  /\b(?:muon|dinh|du dinh|du kien|can|sap|se|chuan bi)\s+(?:mua|ban)\b/;
const CONSUMES_ANIMAL = /\b(?:bán|giết|mổ|ăn thịt)\b/iu;

/**
 * "tôi muốn chống một đàn gà" is a misheard "nuôi" (or another raising verb):
 * the animal species and group word say what the user means, and it must not
 * open the garden checklist or a farm-profile question instead.
 */
function guardAnimalProduction(
  text: string,
  result: IntentExtractionResult,
): IntentExtractionResult {
  if (hasQuestionCue(text)) return result;
  const normalized = normalizeText(text);
  if (/\b(?:hoi|tu van|noi|biet|xem|tim|chon|dat)\b/.test(normalized)) {
    return result;
  }
  if (/\b(?:thu hoach|xuat chuong|thu duoc|hai)\b/.test(normalized)) {
    return result;
  }
  if (PURCHASE_OR_SALE.test(normalized)) return result;
  if (CONSUMES_ANIMAL.test(text.normalize('NFC'))) return result;
  const matches = matchSpecies(text, CATALOG).filter(
    (match) =>
      !match.uncertain &&
      (match.species.domain === 'LIVESTOCK' || match.species.domain === 'AQUA'),
  );
  if (matches.length === 0) return result;
  const wants = WANT_ANIMAL.test(normalized);
  const raises = RAISE_ANIMAL.test(normalized);
  const group = ANIMAL_GROUP.test(normalized);
  if (!raises && !(wants && group)) return result;
  const animals = matches.filter(
    (match, index, all) =>
      all.findIndex((other) => other.species.code === match.species.code) ===
      index,
  );
  const hasAnimalItem = result.items.some((item) => {
    if (item.intent !== 'create_crop_planting') return false;
    const label = item.slots?.speciesLabel;
    if (typeof label !== 'string') return false;
    const normalizedLabel = normalizeText(label);
    return animals.some((match) =>
      [match.species.name, ...match.species.aliases]
        .map((alias) => normalizeText(alias))
        .includes(normalizedLabel),
    );
  });
  const profileContext =
    declaresGarden(text) ||
    /\b(?:ho so vuon|ho so ho|khai bao san xuat|thiet lap ho so|cap nhat ho so|sua thong tin ca nhan|muc tieu|nhom can chu y|dien tich|nguon nuoc|loai dat)\b/.test(
      normalized,
    );
  const baseKept = profileContext
    ? result.items.filter((item) => item.intent !== 'uncertain')
    : result.items.filter(
        (item) =>
          !PROFILE_INTENTS.includes(item.intent) &&
          item.intent !== 'uncertain' &&
          item.intent !== 'ask_question',
      );
  const added = hasAnimalItem
    ? []
    : animals.map((match) => ({
        intent: 'create_crop_planting',
        slots: {
          speciesLabel: match.species.name,
          domain: match.species.domain,
          ...(wants ? { planned: true } : {}),
        },
        confidence: 1,
        rawQuote: text.trim(),
      }));
  // A planner may return propose_planting without speciesText; replace that
  // empty placeholder with the animal the sentence actually names.
  const kept =
    added.length > 0 && !profileContext
      ? baseKept.filter(
          (item) =>
            !(
              item.intent === 'create_crop_planting' &&
              typeof item.slots?.speciesLabel !== 'string'
            ),
        )
      : baseKept;
  if (added.length === 0 && kept.length === result.items.length) return result;
  const profileKept = kept.some((item) =>
    PROFILE_INTENTS.includes(item.intent),
  );
  return {
    ...result,
    items: [...added, ...kept],
    mode: profileKept ? 'PROFILE' : 'LOG',
    confidence: 1,
  };
}

/**
 * "Tôi có mảnh vườn 100 m², muốn trồng rau cải và rau muống" declares a garden
 * AND two crops. Models keep one half or the other, so the sentence decides.
 */
function guardPlannedCropItems(
  text: string,
  result: IntentExtractionResult,
): IntentExtractionResult {
  if (!isPlantingPlan(text)) return result;
  const garden = declaresGarden(text);
  // Onboarding asks its own questions about the first crop.
  if (
    !garden &&
    result.items.some((item) => item.intent === 'onboarding_conversation')
  ) {
    return result;
  }
  const named = matchSpecies(text, CATALOG)
    .filter((match) => !match.uncertain && match.species.domain === 'CROP')
    .map((match) => ({ label: match.species.name, quote: match.alias }))
    .reverse();
  const extracted = result.items.filter(
    (item) =>
      item.intent === 'create_crop_planting' &&
      typeof item.slots.speciesLabel === 'string',
  );
  const crops = named.length
    ? named
    : extracted.map((item) => ({
        label: String(item.slots.speciesLabel),
        quote: String(item.slots.speciesLabel),
      }));
  if (crops.length === 0 && !garden) return result;
  const single = crops.length === 1 && !garden;
  const items: ExtractedIntent[] = crops.map((crop) => ({
    intent: 'create_crop_planting',
    slots: {
      ...(single ? extracted[0]?.slots : {}),
      speciesLabel: crop.label,
      domain: 'CROP',
      planned: true,
    },
    ...(single && extracted[0]?.slotProvenance
      ? { slotProvenance: extracted[0].slotProvenance }
      : {}),
    confidence: 1,
    // With several crops the size and place in the sentence are the garden's.
    rawQuote: single ? text.trim() : crop.quote,
  }));
  if (garden) {
    const profile = result.items.find((item) =>
      item.intent.endsWith('_farm_profile'),
    );
    items.unshift({
      ...(profile ?? { slots: {} }),
      intent: profile?.intent ?? 'declare_farm_profile',
      confidence: 1,
      rawQuote: text.trim(),
    });
  }
  const kept = result.items.filter(
    (item) =>
      item.intent !== 'create_crop_planting' &&
      item.intent !== 'uncertain' &&
      !(garden && PROFILE_INTENTS.includes(item.intent)),
  );
  return {
    ...result,
    items: [...items, ...kept],
    mode: garden ? 'PROFILE' : 'LOG',
    confidence: 1,
  };
}

/**
 * "Tôi vừa trồng một luống cải" is planted, whatever the model or the planting
 * tool says; as a plan it would lose its diary entry.
 */
function guardPlantedCrops(
  text: string,
  result: IntentExtractionResult,
): IntentExtractionResult {
  if (!reportsPlanted(text)) return result;
  return {
    ...result,
    items: result.items.map((item) => {
      if (item.intent !== 'create_crop_planting') return item;
      const { planned: _, ...slots } = item.slots;
      return { ...item, slots };
    }),
  };
}

export function guardPlannedCrops(
  text: string,
  result: IntentExtractionResult,
): IntentExtractionResult {
  return guardPlantedCrops(
    text,
    guardAnimalProduction(text, guardPlannedCropItems(text, result)),
  );
}
