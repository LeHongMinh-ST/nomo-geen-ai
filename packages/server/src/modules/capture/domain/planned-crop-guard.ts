import type {
  ExtractedIntent,
  IntentExtractionResult,
} from '../../ai-gateway/domain/ai.ports.js';
import { SPECIES_SEED } from '../../knowledge/domain/species-catalog.js';
import { matchSpecies } from '../../knowledge/domain/species-matcher.js';
import { declaresGarden, isPlantingPlan } from './planned-crop.js';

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

/**
 * "Tôi có mảnh vườn 100 m², muốn trồng rau cải và rau muống" declares a garden
 * AND two crops. Models keep one half or the other, so the sentence decides.
 */
export function guardPlannedCrops(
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
