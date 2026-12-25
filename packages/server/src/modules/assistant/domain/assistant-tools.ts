import { z } from 'zod';
import type {
  ExtractedIntent,
  IntentExtractionResult,
} from '../../../platform/ai-gateway/domain/ai.ports.js';
import { unprocessable } from '../../../shared/errors/domain-error.js';
import {
  actionForItem,
  reportedNotDone,
} from '../../../shared/text/not-done.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { CARE_EVENT_TYPES } from '../../capture/domain/capture.types.js';
import {
  DRAFT_FIELDS,
  type DraftChange,
  type DraftField,
  fieldOfSlot,
} from '../../capture/domain/draft-items.js';
import type { GuardReason } from './assistant.types.js';
import {
  checkHeard,
  checkQuote,
  type HeardCorrection,
  supportedBy,
} from './heard-evidence.js';

export const ASSISTANT_TOOLS_VERSION = 'assistant-tools.v1';

export type ToolKind = 'READ' | 'PROPOSE' | 'ASK';
export type ToolNeed = 'UNIT' | 'PLAN' | 'DRAFT' | null;

const correctionsSchema = z
  .array(
    z
      .object({
        from: z.string().min(1).max(60),
        to: z.string().min(1).max(60),
      })
      .strict(),
  )
  .default([]);

const heardBase = {
  heard: z.string().min(1).max(500),
  corrections: correctionsSchema,
};

const nullText = z.string().min(1).max(500).nullable().optional();
const dateText = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .optional();

export interface AssistantTool {
  name: string;
  kind: ToolKind;
  description: string;
  args: z.ZodObject;
  needs: ToolNeed;
  /** Records work that already happened, so the not-done guard applies. */
  records: boolean;
}

function tool(input: {
  name: string;
  kind: ToolKind;
  description: string;
  args?: Record<string, z.ZodTypeAny>;
  needs?: ToolNeed;
  records?: boolean;
}): AssistantTool {
  const shape = z.object({ ...heardBase, ...(input.args ?? {}) }).strict();
  return {
    name: input.name,
    kind: input.kind,
    description: input.description,
    args: shape as unknown as z.ZodObject,
    needs: input.needs ?? null,
    records: input.records ?? false,
  };
}

const unitArg = { unit: nullText };

const changeSchema = z
  .object({
    field: z.enum(DRAFT_FIELDS),
    action: z.enum(['SET', 'DEFER', 'DROP']).default('SET'),
    said: z.string().min(1).max(200).nullable().optional(),
    option: z.string().min(1).max(160).nullable().optional(),
    item: z.number().int().min(1).max(20).nullable().optional(),
  })
  .strict();
const MAX_CHANGES = 6;
/** One bad change must not cost the user the rest of the sentence. */
const draftCallSchema = z.object({
  heard: z.string().catch(''),
  corrections: correctionsSchema.catch([]),
  changes: z.array(z.unknown()).catch([]),
});

/**
 * The closed set of actions the model may choose. Every tool declares its
 * name, kind, description, schema, prerequisite and side-effect class here;
 * storage/confirmation/deletion never appear.
 */
export const ASSISTANT_TOOLS: readonly AssistantTool[] = [
  tool({
    name: 'read_garden',
    kind: 'READ',
    description:
      'Đọc diện tích, cây trồng, vật nuôi, mục đích trồng trọt của vườn, đất, nước hoặc hồ sơ vườn của hộ. Không dùng khi hỏi bệnh, kê liều, xem lịch hay hỏi mục tiêu của hộ.',
    args: { field: nullText },
  }),
  tool({
    name: 'read_schedule',
    kind: 'READ',
    description:
      'Xem lịch việc chăm sóc đã lưu (hôm nay, ngày mai, tuần này, tuần sau). Không dùng cho câu kể việc đã làm.',
    args: { dayText: nullText },
  }),
  tool({
    name: 'search_knowledge',
    kind: 'READ',
    description:
      'Tra tri thức nông nghiệp đã duyệt hoặc thông tin nông nghiệp hiện có: sâu bệnh, chăm sóc, giá nông sản, thị trường, tin tức, hội chợ, sự kiện. Không dùng để ghi việc hay xem dữ liệu của hộ.',
    args: { question: z.string().min(1).max(500).optional() },
  }),
  tool({
    name: 'read_weather',
    kind: 'READ',
    description:
      'Xem thời tiết khu vực của hộ từ fromDate đến toDate (YYYY-MM-DD; null = hôm nay), tính ngày từ Hôm nay trong ngữ cảnh. Nơi khác dùng search_knowledge.',
    args: { fromDate: dateText, toDate: dateText },
  }),
  tool({
    name: 'check_harvest_safety',
    kind: 'READ',
    description:
      'Kiểm tra theo dữ liệu đã ghi xem đã được thu hoạch, xuất chuồng, lấy trứng hay lấy sữa an toàn chưa, còn thời gian cách ly không. Không dùng để tự kết luận an toàn.',
    args: unitArg,
    needs: 'UNIT',
  }),
  tool({
    name: 'check_product',
    kind: 'READ',
    description:
      'Kiểm tra một phân bón, thuốc hoặc sản phẩm có trong danh mục đã duyệt không, có phù hợp với cây hoặc con đang nuôi không.',
    args: unitArg,
    needs: 'UNIT',
  }),
  tool({
    name: 'propose_garden_profile',
    kind: 'PROPOSE',
    description:
      'Tạo hoặc cập nhật hồ sơ vườn từ lời khai: tên vườn, diện tích khu vườn, mục đích trồng trọt, loại đất, phân/thuốc đã dùng trước đây, địa bàn. Không dùng cho hồ sơ hộ.',
    args: {
      purposeText: nullText,
      soilText: nullText,
      previousInputText: nullText,
    },
  }),
  tool({
    name: 'propose_household_profile',
    kind: 'PROPOSE',
    description:
      'Sửa hồ sơ hộ/người dùng: họ tên, nơi ở, mục tiêu, nhóm cần chú ý. Không dùng để tự xác nhận hay xoá hồ sơ.',
  }),
  tool({
    name: 'propose_planting',
    kind: 'PROPOSE',
    description:
      'Đề xuất ghi cây mới trồng/gieo hoặc con mới nuôi theo lời người dùng, dù vừa làm xong hay mới dự định. Không dùng cho việc chăm sóc đã làm.',
    args: { speciesText: nullText },
  }),
  tool({
    name: 'propose_care_log',
    kind: 'PROPOSE',
    description:
      'Đề xuất ghi việc chăm sóc ĐÃ LÀM (tưới, làm cỏ, tỉa, bắt sâu, cho ăn, cân, kiểm tra nước...). Không dùng cho việc chưa làm hay dự định.',
    args: { activity: z.enum(CARE_EVENT_TYPES), ...unitArg },
    records: true,
  }),
  tool({
    name: 'propose_input_application',
    kind: 'PROPOSE',
    description:
      'Đề xuất ghi lần ĐÃ bón phân, phun thuốc, cho vật nuôi dùng thuốc hoặc tiêm phòng. Không dùng cho dự định hoặc câu hỏi về liều thuốc.',
    args: unitArg,
    records: true,
  }),
  tool({
    name: 'propose_harvest',
    kind: 'PROPOSE',
    description:
      'Đề xuất ghi lần ĐÃ thu hoạch: hái, cắt, xuất chuồng, nhặt trứng, vắt sữa, kéo lưới. Không dùng cho câu hỏi "hái được chưa", "xuất chuồng được chưa".',
    args: unitArg,
    records: true,
  }),
  tool({
    name: 'propose_reschedule',
    kind: 'PROPOSE',
    description:
      'Đề xuất dời lịch một việc chăm sóc đang chờ sang ngày/giờ khác. Chỉ dùng khi hộ đã có lịch chăm sóc.',
    args: unitArg,
    needs: 'PLAN',
  }),
  tool({
    name: 'propose_unit_update',
    kind: 'PROPOSE',
    description:
      'Đề xuất sửa diện tích, số lượng cây/con hoặc trạng thái đã thu hoạch của một đơn vị sản xuất cụ thể (luống, ao, chuồng). Không dùng cho diện tích hay tên chung của cả vườn.',
    args: unitArg,
    needs: 'UNIT',
  }),
  tool({
    name: 'propose_care_plan',
    kind: 'PROPOSE',
    description:
      'Đề xuất tạo kế hoạch chăm sóc theo mẫu đã duyệt cho một luống, ao hoặc chuồng. Không dùng khi chỉ muốn xem lịch.',
    args: unitArg,
    needs: 'UNIT',
  }),
  tool({
    name: 'update_draft',
    kind: 'PROPOSE',
    description:
      'Trả lời câu trợ lý đang hỏi hoặc sửa bản nháp đang mở: điền, đổi, để sau một mục, hoặc bỏ một việc. Chỉ dùng khi có BẢN NHÁP ĐANG MỞ; không dùng để thêm việc mới.',
    args: { changes: z.array(changeSchema).min(1).max(MAX_CHANGES) },
    needs: 'DRAFT',
  }),
  tool({
    name: 'ask_user',
    kind: 'ASK',
    description:
      'Hỏi lại khi không rõ việc, khi người dùng đòi việc ngoài quyền hoặc khi việc chưa xảy ra. Không tự viết câu hỏi.',
    args: { reason: z.enum(['UNCLEAR', 'UNSUPPORTED', 'NOT_DONE_YET']) },
  }),
] as const;

const TOOL_BY_NAME = new Map(
  ASSISTANT_TOOLS.map((entry) => [entry.name, entry]),
);

export const MAX_TOOL_CALLS = 5;

export interface ToolPlanCall {
  name: string;
  arguments: unknown;
}

export interface ReadCall {
  tool: string;
  args: Record<string, unknown>;
  heard: string;
  corrections: HeardCorrection[];
  understood: string;
}

export interface DroppedCall {
  tool: string;
  reason: GuardReason;
}

export interface ProposalCall {
  tool: AssistantTool;
  args: Record<string, unknown>;
  intent: ExtractedIntent;
  heard: string;
  corrections: HeardCorrection[];
}

export interface ToolAudit {
  tool: string;
  status: 'OK' | 'DROPPED';
  reason?: GuardReason;
  /** Which part of the draft; never the words said. */
  field?: DraftField;
}

export interface DraftProblem {
  field: DraftField;
  reason: GuardReason;
}

export interface OpenDraftQuestion {
  pendingSlot?: string;
  options?: Array<{ value: string; label: string }>;
}

export interface TurnWork {
  understoodText: string;
  corrections: HeardCorrection[];
  reads: ReadCall[];
  proposals: ProposalCall[];
  /** PROPOSE calls mapped to the existing capture intents. */
  extraction: IntentExtractionResult;
  asks: Array<{ reason: 'UNCLEAR' | 'UNSUPPORTED' | 'NOT_DONE_YET' }>;
  unitHints: string[];
  /** Checked answers and corrections for the open draft. */
  draftChanges: DraftChange[];
  /** Changes the user meant but whose words could not be trusted. */
  draftProblems: DraftProblem[];
  audit: ToolAudit[];
}

export function toolDefinitions(): Array<{
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}> {
  return ASSISTANT_TOOLS.map((entry) => {
    const schema = z.toJSONSchema(entry.args, { io: 'input' }) as Record<
      string,
      unknown
    > & { $schema?: string };
    delete schema.$schema;
    return {
      name: entry.name,
      description: entry.description,
      parameters: schema,
    };
  });
}

export function findTool(name: string): AssistantTool | undefined {
  return TOOL_BY_NAME.get(name);
}

/** Apply accepted corrections in order to the full original sentence. */
export function applyCorrections(
  transcript: string,
  corrections: readonly HeardCorrection[],
): string {
  let understood = transcript.normalize('NFC');
  for (const correction of corrections) {
    const escaped = correction.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    understood = understood.replace(new RegExp(escaped, 'iu'), correction.to);
  }
  return understood;
}

function normalized(value: string): string {
  return normalizeText(value)
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function actionForProposal(
  toolName: string,
  slots: Record<string, unknown>,
): string | undefined {
  if (toolName === 'propose_care_log') {
    return actionForItem({
      intent: 'log_care_event',
      slots: { eventType: slots.eventType },
    });
  }
  if (toolName === 'propose_input_application') {
    return 'phun';
  }
  if (toolName === 'propose_harvest') return 'thu hoạch';
  return undefined;
}

/**
 * Validates raw model calls into read work and existing capture intents.
 * Unknown tools or extra arguments are a schema error (the caller falls back
 * to `capture.intent`); heard/correction failures only drop that call.
 */
export function toTurnWork(
  calls: readonly ToolPlanCall[],
  transcript: string,
  options: {
    vocabulary: readonly string[];
    mayCorrect: boolean;
    hasFarm?: boolean;
    draft?: OpenDraftQuestion | null;
  },
): TurnWork {
  const parsed: Array<{
    tool: AssistantTool;
    args: Record<string, unknown>;
  }> = calls.map((call) => {
    const tool = findTool(call.name);
    if (!tool) {
      throw unprocessable(
        'AI_INVALID_OUTPUT',
        `Công cụ không nằm trong danh sách: ${call.name}`,
      );
    }
    const result = (
      tool.name === 'update_draft' ? draftCallSchema : tool.args
    ).safeParse(call.arguments);
    if (!result.success) {
      throw unprocessable(
        'AI_INVALID_OUTPUT',
        `Tham số công cụ ${tool.name} không đúng schema.`,
        result.error.issues,
      );
    }
    return { tool, args: result.data as Record<string, unknown> };
  });

  const audit: TurnWork['audit'] = [];
  const checks: Array<{
    tool: AssistantTool;
    args: Record<string, unknown>;
    heard: string;
    corrections: HeardCorrection[];
    understood: string;
    notDone: boolean;
  }> = [];
  const seen = new Set<string>();

  const draftCalls = parsed.filter(({ tool }) => tool.name === 'update_draft');
  const draftWork = readDraftCalls(
    draftCalls.map(({ args }) => args),
    transcript,
    options,
  );
  audit.push(...draftWork.audit);

  for (const { tool, args } of parsed) {
    if (tool.name === 'update_draft') continue;
    const heard = String(args.heard ?? '').trim();
    const rawCorrections = Array.isArray(args.corrections)
      ? (args.corrections as Array<{ from: string; to: string }>)
      : [];
    const check = checkHeard(
      transcript,
      { heard, corrections: rawCorrections },
      { vocabulary: options.vocabulary, mayCorrect: options.mayCorrect },
    );
    if (!check.ok) {
      audit.push({ tool: tool.name, status: 'DROPPED', reason: 'NOT_HEARD' });
      continue;
    }
    // "Tưới rau muống và cải ngọt" is two calls with the same sentence.
    const key = `${tool.name}:${normalized(heard)}:${normalized(String(args.unit ?? ''))}`;
    if (seen.has(key)) {
      audit.push({ tool: tool.name, status: 'DROPPED', reason: 'DUPLICATE' });
      continue;
    }
    if (
      audit.filter((entry) => entry.status === 'OK').length >= MAX_TOOL_CALLS
    ) {
      audit.push({ tool: tool.name, status: 'DROPPED', reason: 'OVER_BUDGET' });
      continue;
    }
    seen.add(key);
    const slots = mapSlots(tool.name, args, check.understood);
    const action = actionForProposal(tool.name, slots);
    if (
      tool.records &&
      (check.notDone || reportedNotDone(transcript, heard, action))
    ) {
      audit.push({
        tool: tool.name,
        status: 'DROPPED',
        reason: 'NOT_DONE_YET',
      });
      continue;
    }
    audit.push({ tool: tool.name, status: 'OK' });
    checks.push({
      tool,
      args,
      heard,
      corrections: check.corrections,
      understood: check.understood,
      notDone: check.notDone,
    });
  }

  const held = checks;
  const allCorrections: HeardCorrection[] = [];
  for (const entry of [...held, draftWork]) {
    for (const correction of entry.corrections) {
      if (
        !allCorrections.some(
          (item) =>
            normalized(item.from) === normalized(correction.from) &&
            normalized(item.to) === normalized(correction.to),
        )
      ) {
        allCorrections.push(correction);
      }
    }
  }
  const understoodText = applyCorrections(transcript, allCorrections);
  const reads: ReadCall[] = [];
  const proposals: ProposalCall[] = [];
  const items: ExtractedIntent[] = [];
  const asks: TurnWork['asks'] = [];
  const unitHints: string[] = [];

  for (const { tool, args, heard, corrections } of held) {
    if (typeof args.unit === 'string' && args.unit.trim()) {
      unitHints.push(args.unit.trim());
    }
    if (tool.kind === 'READ') {
      const readArgs: Record<string, unknown> = {};
      if (
        tool.name === 'search_knowledge' &&
        typeof args.question === 'string'
      ) {
        readArgs.question = args.question.trim();
      } else if (tool.name === 'search_knowledge') {
        readArgs.question = understoodText;
      }
      if (tool.name === 'read_schedule' && typeof args.dayText === 'string') {
        readArgs.dayText = args.dayText.trim();
      }
      if (tool.name === 'read_weather') {
        if (typeof args.fromDate === 'string') {
          readArgs.fromDate = args.fromDate.trim();
        }
        if (typeof args.toDate === 'string') {
          readArgs.toDate = args.toDate.trim();
        }
      }
      if (tool.name === 'read_garden' && typeof args.field === 'string') {
        readArgs.field = args.field.trim();
      }
      if (typeof args.unit === 'string' && args.unit.trim()) {
        readArgs.unit = args.unit.trim();
      }
      reads.push({
        tool: tool.name,
        args: readArgs,
        heard,
        corrections,
        understood: understoodText,
      });
      continue;
    }
    if (tool.kind === 'ASK') {
      asks.push({
        reason:
          (args.reason as TurnWork['asks'][number]['reason']) ?? 'UNCLEAR',
      });
      continue;
    }
    const intent = intentForTool(tool.name, options.hasFarm);
    if (!intent) continue;
    const slots = mapSlots(tool.name, args, understoodText);
    const mapped: ExtractedIntent = {
      intent,
      slots,
      confidence: 1,
      rawQuote: understoodText,
    };
    items.push(mapped);
    proposals.push({
      tool,
      args,
      intent: mapped,
      heard,
      corrections,
    });
  }

  const extraction: IntentExtractionResult = {
    mode:
      items.length > 0 ? modeFor(items[0]?.intent ?? 'ask_question') : 'ASK',
    confidence: 1,
    items,
    modelVersion: 'assistant-tools',
    promptVersion: ASSISTANT_TOOLS_VERSION,
  };
  return {
    understoodText,
    corrections: allCorrections,
    reads,
    proposals,
    extraction,
    asks,
    unitHints: [...new Set(unitHints)],
    draftChanges: draftWork.changes,
    draftProblems: draftWork.problems,
    audit,
  };
}

/** Keeps every change whose words hold up; the rest are reported by field. */
function readDraftCalls(
  calls: Array<Record<string, unknown>>,
  transcript: string,
  options: Parameters<typeof toTurnWork>[2],
): {
  changes: DraftChange[];
  problems: DraftProblem[];
  corrections: HeardCorrection[];
  audit: ToolAudit[];
} {
  const changes: DraftChange[] = [];
  const problems: DraftProblem[] = [];
  const audit: ToolAudit[] = [];
  const drop = (reason: GuardReason, field?: DraftField) =>
    audit.push({
      tool: 'update_draft',
      status: 'DROPPED',
      reason,
      ...(field ? { field } : {}),
    });
  // The quotes are checked one by one, so only the corrections matter here.
  const { corrections, understood } = checkHeard(
    transcript,
    {
      heard: transcript,
      corrections: calls.flatMap(
        (call) => call.corrections as HeardCorrection[],
      ),
    },
    options,
  );
  const asked = fieldOfSlot(options.draft?.pendingSlot);
  const seen = new Set<string>();
  for (const [index, raw] of calls
    .flatMap((call) => call.changes as unknown[])
    .entries()) {
    if (index >= MAX_CHANGES) {
      drop('OVER_BUDGET');
      continue;
    }
    const parsed = changeSchema.safeParse(raw);
    const said = parsed.data?.said?.trim();
    if (!parsed.success || (parsed.data.action === 'SET' && !said)) {
      drop('BAD_ARGUMENTS', parsed.data?.field);
      if (parsed.data) {
        problems.push({ field: parsed.data.field, reason: 'BAD_ARGUMENTS' });
      }
      continue;
    }
    const { field, action, item } = parsed.data;
    const refused =
      action === 'SET' && said ? checkQuote(understood, said, field) : null;
    if (refused) {
      drop(refused, field);
      problems.push({ field, reason: refused });
      continue;
    }
    const label = parsed.data.option?.trim();
    const option =
      label && asked === field
        ? options.draft?.options?.find(
            (entry) => sameWords(entry.label) === sameWords(label),
          )
        : undefined;
    if (label && !option) drop('NOT_AN_OPTION', field);
    const change: DraftChange = {
      field,
      action,
      ...(said ? { said } : {}),
      ...(option ? { option } : {}),
      ...(item ? { item } : {}),
    };
    const key = JSON.stringify(change);
    if (seen.has(key)) continue;
    seen.add(key);
    changes.push(change);
  }
  if (changes.length > 0) audit.push({ tool: 'update_draft', status: 'OK' });
  else if (calls.length > 0 && audit.length === 0) drop('BAD_ARGUMENTS');
  return { changes, problems, corrections, audit };
}

/** The same label whatever its case, spacing or punctuation; accents count. */
export function sameWords(value: string): string {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function mapSlots(
  toolName: string,
  args: Record<string, unknown>,
  understood: string,
): Record<string, unknown> {
  const support = (value: unknown): string | null =>
    typeof value === 'string' ? supportedBy(understood, value) : null;
  switch (toolName) {
    case 'propose_garden_profile': {
      const purpose = support(args.purposeText);
      const soil = support(args.soilText);
      const past = support(args.previousInputText);
      return {
        ...(purpose ? { purpose } : {}),
        ...(soil ? { soilType: soil } : {}),
        ...(past ? { baselineInputNote: past } : {}),
      };
    }
    case 'propose_planting': {
      const species = support(args.speciesText);
      return {
        // The sentence has the last word: guardPlannedCrops drops this when it
        // says the planting is done.
        planned: true,
        ...(species ? { speciesLabel: species } : {}),
      };
    }
    case 'propose_care_log':
      return { eventType: String(args.activity ?? '') };
    default:
      return {};
  }
}

function intentForTool(
  toolName: string,
  hasFarm: boolean | undefined,
): string | null {
  switch (toolName) {
    case 'propose_garden_profile':
      return hasFarm ? 'update_farm_profile' : 'declare_farm_profile';
    case 'propose_household_profile':
      return 'update_household_profile';
    case 'propose_planting':
      return 'create_crop_planting';
    case 'propose_care_log':
      return 'log_care_event';
    case 'propose_input_application':
      return 'record_input_application';
    case 'propose_harvest':
      return 'record_harvest';
    case 'propose_reschedule':
      return 'reschedule_care_task';
    case 'propose_unit_update':
      return 'update_production_unit';
    case 'propose_care_plan':
      return 'request_care_plan';
    default:
      return null;
  }
}

function modeFor(intent: string): IntentExtractionResult['mode'] {
  if (intent === 'request_care_plan') return 'PLAN';
  if (
    intent === 'declare_farm_profile' ||
    intent === 'update_farm_profile' ||
    intent === 'update_household_profile' ||
    intent === 'onboarding_conversation'
  ) {
    return 'PROFILE';
  }
  if (intent === 'ask_question') return 'ASK';
  return 'LOG';
}
