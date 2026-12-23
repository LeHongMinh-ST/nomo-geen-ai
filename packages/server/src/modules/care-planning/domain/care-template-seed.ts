import { AQUA_TEMPLATES } from './care-templates/aqua.js';
import { BASIC_TEMPLATES } from './care-templates/basic.js';
import { CROP_TEMPLATES } from './care-templates/crop.js';
import { LIVESTOCK_TEMPLATES } from './care-templates/livestock.js';
import {
  type SeedCareTemplate,
  templateId,
} from './care-templates/template.js';

/** The ones other code points at by id. */
export const SEED_CARE_TEMPLATE_IDS = {
  rauCai: templateId(501),
  rauMuong: templateId(502),
  gaThit: templateId(503),
  tomSu: templateId(513),
} as const;

/** One schedule for tilapia, carp and shrimp alike; replaced by one for each. */
export const RETIRED_CARE_TEMPLATE_IDS = [templateId(504)];

/**
 * Day 0 is what `basis` says. Days come from `sources`; where a source gives a
 * range the schedule takes a day inside it. No doses: those are on the label.
 */
export const SEED_CARE_TEMPLATES: SeedCareTemplate[] = [
  ...CROP_TEMPLATES,
  ...LIVESTOCK_TEMPLATES,
  ...AQUA_TEMPLATES,
  ...BASIC_TEMPLATES,
];
