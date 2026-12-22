import { HOUSEHOLD_PROFILE_QUESTION_TEMPLATES } from '../../../shared/household/household-profile.js';

/** Presentation helper for capture prompts; flow state lives in the domain. */
export function askForMissingSlot(
  missing: string[],
  options: Array<{ value: string; label: string }> = [],
): { question: string; options: Array<{ value: string; label: string }> } {
  const slot = missing[0];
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
    return {
      question: 'Bạn thu được bao nhiêu? Ví dụ 5 kg hoặc 10 bó.',
      options: [{ value: 'unknown', label: 'Chưa cân' }],
    };
  }
  if (slot === 'harvestQuality') {
    return {
      question: 'Chất lượng đợt này thế nào?',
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
      question: 'Bạn muốn sửa diện tích hay số lượng thành bao nhiêu?',
      options: [],
    };
  }
  if (slot === 'eventType') {
    return {
      question: 'Bạn muốn ghi hoạt động chăm sóc nào?',
      options: [
        { value: 'watering', label: 'Tưới nước' },
        { value: 'weeding', label: 'Làm cỏ' },
        { value: 'pruning', label: 'Tỉa cành/lá' },
        { value: 'manual_pest_removal', label: 'Bắt sâu thủ công' },
        { value: 'observation', label: 'Ghi quan sát' },
        { value: 'feeding', label: 'Cho ăn' },
        { value: 'weighing', label: 'Cân mẫu' },
        { value: 'water_quality_check', label: 'Đo nước' },
      ],
    };
  }
  if (slot === 'farmName') {
    return { question: 'Bạn muốn đặt tên hồ sơ vườn là gì?', options };
  }
  if (slot === 'location') {
    return {
      question:
        'Vườn của bạn ở tỉnh và xã nào ạ? Nếu tiện, bạn kể thêm: đất trồng thế nào, đã từng bón phân hay dùng thuốc gì chưa, và dự kiến trồng khi nào.',
      options,
    };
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
      question:
        'Chưa có mẫu kế hoạch chăm sóc đã duyệt cho loại cây này. Bạn muốn chọn loại cây khác không?',
      options,
    };
  }
  if (slot === 'startDate') {
    return {
      question: 'Bạn muốn bắt đầu kế hoạch chăm sóc từ ngày nào?',
      options,
    };
  }
  if (slot === 'product') {
    return {
      question: 'Bạn đã dùng sản phẩm nào (tên/nhãn đã có trong danh mục)?',
      options,
    };
  }
  if (slot === 'appliedAt') {
    return {
      question: 'Bạn đã bón/phun vào ngày hoặc lúc nào?',
      options: [],
    };
  }
  if (slot === 'outputType') {
    return {
      question: 'Bạn cần kiểm tra an toàn cho sản phẩm thu hoạch nào?',
      options: [
        { value: 'PRODUCE', label: 'Rau/quả (PRODUCE)' },
        { value: 'MEAT', label: 'Thịt (MEAT)' },
        { value: 'EGG', label: 'Trứng (EGG)' },
        { value: 'MILK', label: 'Sữa (MILK)' },
        { value: 'AQUA', label: 'Thủy sản (AQUA)' },
      ],
    };
  }
  return { question: 'Bạn cần bổ sung thông tin gì thêm?', options: [] };
}
