import type { ProductionDomain } from '@prisma/client';
import type {
  CareTemplateScope,
  CareTemplateStageDef,
  CareTemplateTaskDef,
} from '../care-planning.js';

export interface SeedCareTemplate {
  id: string;
  code: string;
  name: string;
  status: 'APPROVED';
  version: number;
  domain: ProductionDomain;
  scope: CareTemplateScope & { sources: string[] };
  stages: CareTemplateStageDef[];
}

export const templateId = (suffix: number) =>
  `01900000-0000-7000-8000-000000000${suffix}`;

/** Inputs with a withdrawal time, and selling: always through the safety flow. */
const SAFETY_TASK_TYPES = new Set([
  'fertilize',
  'spray',
  'inject',
  'vaccination',
  'harvest',
]);

/** `days`: one day, or [first, every, last] for work that repeats. */
export function task(
  taskType: string,
  days: number | [first: number, every: number, last: number],
  title: string,
  instructions: string,
  dueTime = '07:00',
): CareTemplateTaskDef {
  const [offsetDays, everyDays, untilDay] =
    typeof days === 'number' ? [days] : days;
  return {
    taskType,
    offsetDays,
    ...(everyDays && untilDay ? { everyDays, untilDay } : {}),
    title,
    dueTime,
    instructions,
    safetyRequired: SAFETY_TASK_TYPES.has(taskType),
  };
}

export const FERTILIZE_NOTE =
  'Kiểm tra an toàn trước khi bón; ghi loại phân, lượng bón theo nhãn và thời gian cách ly.';
export const VACCINE_NOTE =
  'Chỉ tiêm con khỏe, liều và cách dùng theo nhãn; hỏi thú y địa phương vì lịch có thể đổi theo vùng dịch.';
export const HARVEST_NOTE =
  'Kiểm tra thời gian cách ly thuốc và phân trước khi thu hoạch.';
export const SELL_NOTE =
  'Kiểm tra thời gian ngưng thuốc trước khi bán hoặc giết mổ; mốc này là ước tính, xem cân nặng thực tế.';
export const PEST_NOTE =
  'Xem mặt dưới lá và ngọn non. Bắt sâu, ngắt lá bệnh trước; chỉ phun khi thật cần và phải kiểm tra an toàn.';
export const WATER_NOTE =
  'Tưới sáng sớm hoặc chiều mát, nắng nóng thì tưới thêm lần nữa; đất còn ẩm hoặc vừa mưa thì bỏ qua.';

/** A book of `rag-data/`, by its number at the publisher's library. */
export const book = (title: string, eid: number) =>
  `Sách "${title}": https://thuviencoso.vn/ViewBook.aspx?eid=${eid}`;

export const TBKT_RAU =
  'Cục Bảo vệ thực vật, Tiến bộ kỹ thuật quy trình rau an toàn: https://ppd.gov.vn/FileUpload/Documents/P.%20Ke%20hoach/TBKT/2.1.%20TBKT%20QT%20RAU%20AN%20TOAN.pdf';

type TemplateSeed = Pick<
  SeedCareTemplate,
  'id' | 'code' | 'name' | 'domain' | 'stages'
> & {
  version?: number;
  speciesIds: string[];
  speciesLabels: string[];
  excludeLabels?: string[];
  basis: string;
  sources: string[];
};

export function template({
  version = 1,
  speciesIds,
  speciesLabels,
  excludeLabels = [],
  basis,
  sources,
  ...rest
}: TemplateSeed): SeedCareTemplate {
  return {
    ...rest,
    status: 'APPROVED',
    version,
    scope: {
      speciesIds,
      speciesLabels,
      excludeLabels,
      regionCodes: [],
      seasons: [],
      basis,
      sources,
    },
  };
}
