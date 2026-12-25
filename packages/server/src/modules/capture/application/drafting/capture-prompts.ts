import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { HOUSEHOLD_PROFILE_QUESTION_TEMPLATES } from '../../../../shared/household/household-profile.js';
import { CARE_LABEL } from '../../domain/capture.types.js';
import type { GardenField } from '../../domain/garden-checklist.js';
import { countedAnimal } from '../../domain/planting-scale.js';
import type { CaptureUnitContext } from './capture-build-context.js';
import { type AskedAbout, harvestWords } from './capture-harvest-draft.js';

/** Asks for the day; planned livestock use its own wording. */
export function plannedStartQuestion(drafts?: CaptureDraftInput[]): string {
  const animal = drafts?.find(
    (draft) =>
      draft.entityType === 'PRODUCTION_UNIT' &&
      draft.payload.planned === true &&
      (draft.payload.domain === 'LIVESTOCK' || draft.payload.domain === 'AQUA'),
  );
  if (animal) {
    const label =
      typeof animal.payload.speciesLabel === 'string'
        ? animal.payload.speciesLabel.trim().toLowerCase()
        : '';
    return label
      ? `Bạn dự kiến bắt đầu nuôi ${label} khi nào?`
      : 'Bạn dự kiến bắt đầu nuôi khi nào?';
  }
  return 'Bạn dự kiến trồng khi nào?';
}

const GARDEN_QUESTION: Record<
  GardenField,
  { question: string; options: Array<{ value: string; label: string }> }
> = {
  location: {
    question:
      'Vườn của bạn ở tỉnh và xã nào ạ? Bạn nói tên tỉnh và xã giúp mình.',
    options: [],
  },
  plannedStart: {
    question: 'Bạn dự kiến trồng khi nào?',
    options: ['Hôm nay', 'Ngày mai', 'Tuần sau'].map((label) => ({
      value: label,
      label,
    })),
  },
  areaM2: {
    question: 'Diện tích khu vườn khoảng bao nhiêu mét vuông?',
    options: [],
  },
  crops: {
    question: 'Bạn dự kiến trồng hoặc nuôi những cây, con gì?',
    options: [],
  },
  soilType: {
    question: 'Đất hiện tại ở vườn thế nào? Ví dụ đất thịt, đất pha cát.',
    options: [],
  },
  baselineInputNote: {
    question: 'Trước đây bạn đã dùng loại phân bón hay thuốc nào chưa?',
    options: [],
  },
  purpose: {
    question: 'Bạn trồng, nuôi chủ yếu để làm gì?',
    options: [],
  },
};

export const GARDEN_CHECKLIST_ACTIONS = [
  { value: 'defer', label: 'Để sau' },
  { value: 'review', label: 'Xem bản nháp' },
] as const;

/** One garden-profile item per turn, with Để sau / Xem bản nháp buttons. */
export function gardenFieldQuestion(field: GardenField): {
  question: string;
  options: Array<{ value: string; label: string }>;
} {
  const item = GARDEN_QUESTION[field];
  return {
    question: item.question,
    options: [...item.options, ...GARDEN_CHECKLIST_ACTIONS],
  };
}

/** Only the work that exists for this kind of plant or animal. */
const CARE_BY_DOMAIN: Record<string, string[]> = {
  CROP: ['watering', 'weeding', 'pruning', 'manual_pest_removal'],
  LIVESTOCK: ['feeding', 'weighing'],
  AQUA: ['feeding', 'water_quality_check', 'weighing'],
};
const OUTPUT_OPTIONS = [
  { value: 'PRODUCE', label: 'Rau, quả' },
  { value: 'MEAT', label: 'Thịt' },
  { value: 'EGG', label: 'Trứng' },
  { value: 'MILK', label: 'Sữa' },
  { value: 'AQUA', label: 'Thủy sản' },
];

/** The plant or animal the next question is about, so it uses its words. */
export async function askedAbout(
  drafts: CaptureDraftInput[],
  slot: string,
  loadUnits: () => Promise<CaptureUnitContext[]>,
): Promise<AskedAbout> {
  const draft =
    drafts.find((item) => item.missingRequired.includes(slot)) ??
    drafts.find((item) => item.entityType === 'PRODUCTION_UNIT');
  if (!draft) return {};
  const { outputType, speciesLabel, domain, eventType } = draft.payload;
  if (slot === 'product') return { eventType: String(eventType ?? '') };
  const unitId = draft.payload.unitId ?? draft.targetId;
  const unit = unitId
    ? (await loadUnits()).find((item) => item.id === unitId)
    : undefined;
  if (!unit && typeof speciesLabel !== 'string') return {};
  return {
    domain: unit?.domain ?? String(domain ?? ''),
    speciesLabel: unit?.speciesLabel ?? String(speciesLabel),
    ...(typeof outputType === 'string' ? { outputType } : {}),
  };
}

/** Presentation helper for capture prompts; flow state lives in the domain. */
export function askForMissingSlot(
  missing: string[],
  options: Array<{ value: string; label: string }> = [],
  about: AskedAbout = {},
): { question: string; options: Array<{ value: string; label: string }> } {
  const slot = missing[0];
  const label = about.speciesLabel?.trim() ?? '';
  const name = label.charAt(0).toLowerCase() + label.slice(1);
  const animal = about.domain === 'LIVESTOCK' || about.domain === 'AQUA';
  const template = (
    key: keyof typeof HOUSEHOLD_PROFILE_QUESTION_TEMPLATES,
  ) => ({
    question: HOUSEHOLD_PROFILE_QUESTION_TEMPLATES[key].question,
    options:
      options.length > 0
        ? options
        : HOUSEHOLD_PROFILE_QUESTION_TEMPLATES[key].chips.map((chip) => ({
            value: chip.value,
            label: chip.label,
          })),
  });
  if (slot === 'species') {
    return {
      question: HOUSEHOLD_PROFILE_QUESTION_TEMPLATES.species.question,
      options,
    };
  }
  if (slot === 'productionScale' && name) {
    return animal
      ? {
          question: `Bạn nuôi khoảng bao nhiêu ${countedAnimal(name)}?`,
          options: [],
        }
      : {
          ...template(slot),
          question: `Bạn trồng ${name} trên khoảng bao nhiêu mét vuông?`,
        };
  }
  if (slot === 'productionStart' && name) {
    return {
      ...template(slot),
      question: `Bạn ${animal ? 'nuôi' : 'trồng'} ${name} từ lúc nào?`,
    };
  }
  if (
    slot === 'householdLocation' ||
    slot === 'householdProfileUpdate' ||
    slot === 'productionStart' ||
    slot === 'productionScale' ||
    slot === 'displayName' ||
    slot === 'goals' ||
    slot === 'sensitiveGroups'
  ) {
    return template(slot);
  }
  if (slot === 'target') {
    return {
      question: 'Bạn muốn ghi việc này cho luống, chuồng, ao hay cây nào?',
      options,
    };
  }
  if (slot === 'siteChoice') {
    return {
      question: 'Nơi này đã có rồi. Bạn ghi vào đó hay tạo nơi mới?',
      options: [
        { value: 'site_reuse', label: 'Ghi vào nơi đang có' },
        { value: 'site_new', label: 'Tạo nơi mới' },
      ],
    };
  }
  if (slot === 'harvestQuantity') {
    const { question, notYet } = harvestWords(about);
    return { question, options: [{ value: 'unknown', label: notYet }] };
  }
  if (slot === 'harvestQuality') {
    return {
      question:
        `Chất lượng ${harvestWords(about).product} đợt này thế nào?`.replace(
          /\s+/g,
          ' ',
        ),
      options: [
        { value: 'excellent', label: 'Rất tốt' },
        { value: 'good', label: 'Tốt' },
        { value: 'fair', label: 'Khá' },
        { value: 'temporary', label: 'Tạm' },
        { value: 'poor', label: 'Kém' },
        { value: 'skip', label: 'Bỏ qua' },
      ],
    };
  }
  if (slot === 'careTaskLink') {
    return {
      question:
        'Trong lịch còn nhiều việc cùng loại chưa xong. Lần này tính cho việc nào?',
      options,
    };
  }
  if (slot === 'careTask') {
    return {
      question:
        options.length > 0
          ? 'Bạn muốn dời lịch việc nào?'
          : 'Lịch chăm sóc của bạn chưa có việc nào đang chờ để dời.',
      options,
    };
  }
  if (slot === 'dueDate') {
    return { question: 'Bạn muốn dời việc này sang ngày nào?', options };
  }
  if (slot === 'unitUpdate') {
    return {
      question: `Bạn muốn sửa diện tích hay ${
        !about.domain ? 'số lượng' : animal ? 'số con' : 'số cây'
      } thành bao nhiêu?`,
      options: [],
    };
  }
  if (slot === 'eventType') {
    return {
      question: `Bạn đã làm việc gì${name ? ` cho ${name}` : ''}?`,
      options: [
        ...(CARE_BY_DOMAIN[about.domain ?? ''] ??
          new Set(Object.values(CARE_BY_DOMAIN).flat())),
        'observation',
      ].map((value) => {
        const care = CARE_LABEL[value] ?? value;
        return { value, label: care.charAt(0).toUpperCase() + care.slice(1) };
      }),
    };
  }
  if (slot === 'farmName') {
    return { question: 'Bạn muốn đặt tên hồ sơ vườn là gì?', options };
  }
  if (slot === 'location') {
    return gardenFieldQuestion('location');
  }
  if (slot === 'profile') {
    return {
      question: 'Bạn chưa có hồ sơ vườn. Bạn muốn khai báo hồ sơ mới không?',
      options,
    };
  }
  if (slot === 'profileUpdate') {
    return {
      question: 'Bạn muốn cập nhật thông tin nào của hồ sơ vườn?',
      options,
    };
  }
  if (slot === 'template') {
    return {
      question: `Mình chưa có lịch chăm sóc cho ${name || 'loài này'}. Bạn có muốn lập lịch cho cây hay con khác không?`,
      options,
    };
  }
  if (slot === 'plannedStart') {
    const prompt = gardenFieldQuestion('plannedStart');
    if (about.domain === 'LIVESTOCK' || about.domain === 'AQUA') {
      const label = about.speciesLabel?.trim().toLowerCase();
      return {
        ...prompt,
        options: prompt.options.filter((option) => option.value !== 'review'),
        question: label
          ? `Bạn dự kiến bắt đầu nuôi ${label} khi nào?`
          : 'Bạn dự kiến bắt đầu nuôi khi nào?',
      };
    }
    return prompt;
  }
  if (
    slot === 'areaM2' ||
    slot === 'crops' ||
    slot === 'soilType' ||
    slot === 'baselineInputNote' ||
    slot === 'purpose'
  ) {
    return gardenFieldQuestion(slot);
  }
  if (slot === 'startDate') {
    return {
      question: 'Bạn muốn bắt đầu kế hoạch chăm sóc từ ngày nào?',
      options,
    };
  }
  if (slot === 'product') {
    return {
      question:
        about.eventType === 'fertilizing'
          ? 'Bạn đã bón loại phân nào? Ví dụ phân chuồng, phân NPK hoặc phân đạm.'
          : 'Bạn đã dùng sản phẩm nào? Đọc tên in trên bao bì giúp mình nhé.',
      options,
    };
  }
  if (slot === 'appliedAt') {
    return {
      question: animal
        ? 'Bạn đã dùng vào ngày nào?'
        : 'Bạn đã bón hoặc phun vào ngày nào?',
      options: [],
    };
  }
  if (slot === 'outputType') {
    return about.domain === 'LIVESTOCK'
      ? {
          question: `Bạn nuôi ${name} lấy thịt, trứng hay sữa?`,
          options: OUTPUT_OPTIONS.filter(({ value }) =>
            ['MEAT', 'EGG', 'MILK'].includes(value),
          ),
        }
      : { question: 'Bạn sẽ thu hoạch thứ gì?', options: OUTPUT_OPTIONS };
  }
  return { question: 'Bạn còn thông tin gì cần bổ sung không?', options: [] };
}
