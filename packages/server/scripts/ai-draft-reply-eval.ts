/**
 * Live evaluation of replies and corrections to an open draft: the built
 * application, the real LLM, a throwaway database, one household per case.
 *
 *   TEST_DATABASE_URL=… pnpm test:drafts [-- --runs 3] [--split holdout]
 *     [--only dev-3,dev-talk-1] [--shard 1/3] [--concurrency 8]
 *
 * The whole draft is compared after every sentence, not the tools chosen.
 */
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import type {
  DraftReplyCase,
  DraftSetup,
} from '../src/eval/voice-tools/draft-reply-cases.js';
import type { AssistantService as Assistant } from '../src/modules/assistant/application/assistant.service.js';
import type { AiGatewayService as Gateway } from '../src/platform/ai-gateway/application/ai-gateway.service.js';
import type { PrismaService as Prisma } from '../src/shared/database/prisma.service.js';

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    runs: { type: 'string', default: '1' },
    concurrency: { type: 'string', default: '8' },
    split: { type: 'string' },
    only: { type: 'string' },
    shard: { type: 'string', default: '1/1' },
    debug: { type: 'boolean', default: false },
  },
});
const runs = Math.min(Math.max(Number(values.runs) || 1, 1), 10);
const concurrency = Math.min(Math.max(Number(values.concurrency) || 8, 1), 8);
const [shard = 1, shards = 1] = values.shard.split('/').map(Number);

// Nest needs decorator metadata, which only the build has; `node` runs this
// file as it is, so that there is one copy of Nest.
const built = (path: string) => import(`../dist/${path}.js`);
const [
  { DRAFT_REPLY_CASES, DRAFT_SETUPS },
  { serviceUnavailable },
  { uuidv7 },
  { integrationDatabaseUrl },
  { addDaysToDateString, toVietnamDateString },
] = await Promise.all([
  built('eval/voice-tools/draft-reply-cases'),
  built('shared/errors/domain-error'),
  built('shared/id/uuid-v7'),
  built('shared/testing/integration-db'),
  built('shared/time/vietnam-time'),
]);
const testDatabase: string | undefined = integrationDatabaseUrl();
process.loadEnvFile('../../.env');
if (!testDatabase || !process.env.AI_API_KEY) {
  console.error('Cần TEST_DATABASE_URL (CSDL thử) và AI_API_KEY.');
  process.exit(1);
}
Object.assign(process.env, {
  DATABASE_URL: testDatabase,
  WEATHER_SCHEDULER_ENABLED: 'false',
  CARE_REMINDER_ENABLED: 'false',
  OUTBOX_WORKER_ENABLED: 'false',
  MEDIA_CLEANUP_ENABLED: 'false',
});
setDefaultAutoSelectFamilyAttemptTimeout(5_000);

const [
  { AppModule },
  { AssistantService },
  { AiGatewayService },
  { PrismaService },
] = await Promise.all([
  built('app.module'),
  built('modules/assistant/application/assistant.service'),
  built('platform/ai-gateway/application/ai-gateway.service'),
  built('shared/database/prisma.service'),
]);
const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error'],
});
const assistant: Assistant = app.get(AssistantService);
const gateway: Gateway = app.get(AiGatewayService);
const prisma: Prisma = app.get(PrismaService);

const today = toVietnamDateString();
const NAME = 'AbaGreen';
await prisma.product.upsert({
  where: { productKey_version: { productKey: 'EVAL_ABAGREEN', version: 1 } },
  update: {},
  create: {
    id: uuidv7(),
    productKey: 'EVAL_ABAGREEN',
    name: NAME,
    activeIngredient: 'thử nghiệm',
    status: 'APPROVED',
  },
});

/** While a household is being set up, its scripted reading replaces the LLM. */
const scripts = new Map<string, DraftSetup['says']>();
const reads = new Map<string, Array<{ ms: number; ok: boolean }>>();
const realPlan = gateway.plan.bind(gateway);
const realExtract = gateway.extract.bind(gateway);
gateway.plan = async (input, context) => {
  const household = context?.householdId ?? '';
  if (scripts.has(household)) {
    throw serviceUnavailable('AI_TIMEOUT', 'đang dựng bản nháp');
  }
  const started = performance.now();
  const log = (ok: boolean) =>
    reads.set(household, [
      ...(reads.get(household) ?? []),
      { ms: performance.now() - started, ok },
    ]);
  try {
    const plan = await realPlan(input, context);
    log(true);
    if (values.debug) {
      console.log(
        `PLAN ${Math.round(performance.now() - started)} ms ${JSON.stringify(plan.usage)} ${JSON.stringify(plan.calls)}`,
      );
    }
    return plan;
  } catch (error) {
    log(false);
    console.log(
      `LLM  không đọc được: ${(error as { code?: string }).code ?? String(error)} sau ${Math.round(performance.now() - started)} ms`,
    );
    throw error;
  }
};
gateway.extract = async (text, context, history) => {
  const says = scripts.get(context?.householdId ?? '');
  if (!says) return realExtract(text, context, history);
  return {
    mode: 'LOG',
    confidence: 0.95,
    items: says.map((item) => ({
      intent: item.intent,
      slots: item.slots ?? {},
      confidence: 0.95,
      rawQuote: item.text,
    })),
    modelVersion: 'eval-setup',
    promptVersion: 'eval-setup',
  } as Awaited<ReturnType<Gateway['extract']>>;
};

/** The buttons list the newest bed first: Cải ngọt, Rau muống, Dưa leo. */
const BEDS = [
  ['CROP_CABBAGE_SWEET', 'Cải ngọt'],
  ['CROP_WATER_SPINACH', 'Rau muống'],
  ['CROP_CUCUMBER', 'Dưa leo'],
] as const;

async function household(setup: DraftSetup) {
  const accountId = uuidv7();
  const householdId = uuidv7();
  await prisma.account.create({
    data: {
      id: accountId,
      loginIdentifier: `eval-${accountId}@local`,
      passwordHash: 'not-used',
      role: 'USER',
      status: 'ACTIVE',
    },
  });
  await prisma.household.create({
    data: {
      id: householdId,
      ownerAccountId: accountId,
      displayName: 'Hộ đánh giá',
      provinceCode: '01',
      communeCode: '00454',
      goals: ['family_food'],
      sensitiveGroups: [],
    },
  });
  if (!setup.noGarden) {
    const farmId = uuidv7();
    await prisma.farm.create({
      data: {
        id: farmId,
        householdId,
        displayName: 'Vườn nhà',
        type: 'GARDEN',
        isDefault: true,
        provinceCode: '01',
        communeCode: '00454',
        areaM2: 500,
        purpose: 'trồng rau',
        soilType: 'đất thịt',
      },
    });
    for (const [index, [speciesId, speciesLabel]] of [
      ...BEDS.entries(),
    ].reverse()) {
      const siteId = uuidv7();
      await prisma.site.create({
        data: {
          id: siteId,
          farmId,
          type: 'LUONG',
          name: `Luống ${index + 1}`,
          areaM2: 40,
        },
      });
      await prisma.productionUnit.create({
        data: {
          id: uuidv7(),
          siteId,
          speciesId,
          speciesLabel,
          catalogStatus: 'VERIFIED',
          startDate: new Date('2026-11-20T00:00:00Z'),
          createdAt: new Date(Date.now() - index * 60_000),
          status: 'ACTIVE',
          areaM2: 40,
        },
      });
    }
  }
  return {
    accountId,
    householdId,
    role: 'USER' as const,
    sessionId: uuidv7(),
  };
}

type Payload = Record<string, unknown>;
const dayOf = (at: unknown) => {
  if (!at) return 'D?';
  const day = toVietnamDateString(new Date(String(at)));
  const offset =
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
    86_400_000;
  return offset === 0 ? 'D0' : `D${offset > 0 ? '+' : ''}${offset}`;
};
const bracket = (...parts: unknown[]) =>
  parts
    .filter((part) => part !== undefined && part !== null && part !== '')
    .map((part) => ` [${part}]`)
    .join('');

/** The draft as `draft-reply-cases.ts` writes it. */
async function draftLines(householdId: string) {
  const session = await prisma.captureSession.findFirst({
    where: { householdId },
    orderBy: { createdAt: 'desc' },
  });
  const drafts = session
    ? await prisma.entityDraft.findMany({
        where: { sessionId: session.id },
        orderBy: { id: 'asc' },
      })
    : [];
  const payloads = drafts.map((draft) => ({
    type: draft.entityType as string,
    payload: draft.payload as Payload,
  }));
  const lines: string[] = [];
  for (const { type, payload } of payloads) {
    if (type === 'FARM_PROFILE') {
      lines.push(
        `farm${bracket(
          payload.areaM2 && `${payload.areaM2} m²`,
          payload.communeCode && 'place',
          payload.soilType && `soil: ${payload.soilType}`,
          payload.baselineInputNote && `past: ${payload.baselineInputNote}`,
        )}`,
      );
    } else if (type === 'PRODUCTION_UNIT') {
      const site = payloads.find(
        (item) =>
          item.type === 'SITE' && item.payload.localRef === payload.siteRef,
      )?.payload;
      const area = site?.areaM2 ?? payload.areaM2;
      lines.push(
        `${payload.planned ? 'plan' : 'plant'} ${payload.speciesLabel} ${dayOf(payload.startDate)}${bracket(
          payload.stockCount && `${payload.stockCount} con`,
          area && `${area} m²`,
        )}`,
      );
    } else if (type === 'EVENT_LOG' && !payload.unitRef) {
      const crop = String(payload.unitLabel ?? '').split(' - ')[0] || '?';
      const isInput = payload.intent === 'record_input_application';
      const amount =
        typeof payload.quantity === 'number'
          ? `${payload.quantityApprox ? '~' : ''}${payload.quantity} ${payload.quantityUnit ?? payload.unit ?? 'kg'}`
          : payload.quantity;
      const quality = payload.quality ?? payload.qualityGrade;
      lines.push(
        `${payload.eventType}@${crop} ${dayOf(payload.occurredAt)}${bracket(
          isInput &&
            (payload.productText === payload.note
              ? '?'
              : (payload.productText ?? '?')),
          amount,
          quality === 'unknown' ? undefined : quality,
        ).replace(' [false]', '')}`,
      );
    }
  }
  return { lines, state: session?.state as string | undefined };
}

function dated(lines: string[]): string[] {
  let monday = 1;
  while (
    new Date(`${addDaysToDateString(today, monday)}T00:00:00Z`).getUTCDay() !==
    1
  ) {
    monday += 1;
  }
  return lines.map((line) => line.replace('D(T2)', `D+${monday}`));
}

const same = (a: string[], b: string[]) =>
  a.length === b.length &&
  [...a].sort().join('\n').toLowerCase() ===
    [...b].sort().join('\n').toLowerCase();

/** Something filled in that neither the old draft nor the right one has. */
function wrongValues(got: string[], before: string[], right: string[][]) {
  const tokens = (line: string) =>
    line.toLowerCase().match(/^\S+@|\[[^\]]*\]|d[?+\-\d]+|[^\s@[\]]+/g) ?? [];
  const known = new Set([before, ...right].flat().flatMap(tokens));
  // `[?]` is a question to the user, not a value.
  const invented = got
    .flatMap(tokens)
    .filter((token) => token !== '[?]' && !known.has(token));
  // A known value on the wrong line, or a change nobody asked for.
  const allowed = [before, ...right]
    .flat()
    .map((line) => new Set(tokens(line)));
  const misplaced = got.filter(
    (line) =>
      !allowed.some((set) =>
        tokens(line).every((token) => token === '[?]' || set.has(token)),
      ) &&
      !invented.length &&
      right.every((lines) => !lines.some((item) => covers(item, line, before))),
  );
  return [...invented, ...misplaced];
}

/** Every part of `line` is in the right line or in the line it came from. */
function covers(right: string, line: string, before: string[]) {
  const parts = (value: string) =>
    value.toLowerCase().split(/ (?=\[|d[?+\-\d])|@/);
  return before.some((old) => {
    const known = new Set([...parts(right), ...parts(old)]);
    return parts(line).every((part) => known.has(part));
  });
}

type Path = 'nhanh' | 'LLM' | 'dự phòng' | 'chặn';
interface Observed {
  id: string;
  split: DraftReplyCase['split'];
  offTopic: boolean;
  say: string;
  ok: boolean;
  changedOffTopic: boolean;
  wrong: string[];
  path: Path;
  ms?: number;
  unreadable: boolean;
  prescription: boolean;
  detail: string;
}

async function observe(testCase: DraftReplyCase): Promise<Observed[]> {
  const setup: DraftSetup = DRAFT_SETUPS[testCase.setup];
  const actor = await household(setup);
  const { householdId } = actor;
  scripts.set(householdId, setup.says);
  let { conversationId } = await assistant.sendMessage(actor, {
    text: setup.says.map((item) => item.text).join('. '),
    modality: 'VOICE',
  });
  for (const value of setup.taps ?? []) {
    await assistant.sendMessage(actor, {
      conversationId,
      choice: { value, label: 'Để sau' },
    });
  }
  scripts.delete(householdId);
  let before = (await draftLines(householdId)).lines;
  if (!same(before, dated(setup.draft))) {
    throw new Error(
      `Dựng bản nháp ${testCase.setup} sai: ${before.join(' | ')} ≠ ${setup.draft.join(' | ')}`,
    );
  }
  const observed: Observed[] = [];
  for (const turn of testCase.turns) {
    reads.delete(householdId);
    const response = await assistant.sendMessage(actor, {
      conversationId,
      text: turn.say,
      modality: 'VOICE',
    });
    conversationId = response.conversationId;
    const after = await draftLines(householdId);
    const right = [turn.draft, ...(turn.or ? [turn.or] : [])].map((draft) =>
      draft === 'SAME' ? before : dated(draft),
    );
    const text = [
      response.readAnswer?.text,
      response.answer?.text,
      response.clarification?.question,
    ]
      .filter(Boolean)
      .join(' ⏎ ');
    const draftOk = right.some((lines) => same(after.lines, lines));
    const answered =
      !turn.answers ||
      Boolean(response.readAnswer?.text) ||
      response.kind === 'ANSWER' ||
      text.includes('Lưu lần dùng này xong');
    const saved = after.state === 'DONE';
    const calls = reads.get(householdId) ?? [];
    observed.push({
      id: testCase.id,
      split: testCase.split,
      offTopic: testCase.offTopic === true,
      say: turn.say,
      ok: draftOk && answered && saved === (turn.saved === true),
      changedOffTopic: testCase.offTopic === true && !same(after.lines, before),
      wrong: draftOk ? [] : wrongValues(after.lines, before, right),
      path:
        response.kind === 'BLOCKED'
          ? 'chặn'
          : calls.some((call) => call.ok)
            ? 'LLM'
            : calls.length > 0
              ? 'dự phòng'
              : 'nhanh',
      ...(calls.length > 0
        ? { ms: calls.reduce((sum, call) => sum + call.ms, 0) }
        : {}),
      unreadable: text.includes('Mình chưa nghe rõ'),
      prescription: response.blockedReason === 'PRESCRIPTION_NOT_ALLOWED',
      detail: `${before.join(' | ')} → ${after.lines.join(' | ')}${after.state === 'DONE' ? ' (đã lưu)' : ''}\n       đúng: ${right.map((lines) => lines.join(' | ')).join(' HOẶC ')}\n       trả lời: ${text.slice(0, 260)}`,
    });
    before = after.lines;
  }
  return observed;
}

const only = values.only?.split(',');
const tasks = Array.from(
  { length: runs },
  () => DRAFT_REPLY_CASES as DraftReplyCase[],
)
  .flat()
  .filter(({ id, split }) =>
    only ? only.includes(id) : !values.split || values.split === split,
  )
  .filter((_, index) => index % shards === shard - 1);
const results: Observed[] = [];
let broken = 0;
let cursor = 0;
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (cursor < tasks.length) {
      const task = tasks[cursor++] as DraftReplyCase;
      try {
        results.push(...(await observe(task)));
      } catch (error) {
        broken += 1;
        console.log(`LỖI  ${task.id}: ${String(error).slice(0, 300)}`);
      }
    }
  }),
);
await app.close();

for (const item of results.filter((entry) => !entry.ok)) {
  console.log(
    `SAI  ${item.id} "${item.say}" [${item.path}]${item.wrong.length ? ` GIÁ TRỊ SAI: ${item.wrong.join(', ')}` : ''}\n       ${item.detail}`,
  );
}
const rate = (list: Observed[]) => {
  const ok = list.filter((item) => item.ok).length;
  return {
    share: list.length ? ok / list.length : 1,
    text: `${ok}/${list.length} (${((100 * ok) / (list.length || 1)).toFixed(1)}%)`,
  };
};
const all = rate(results);
const held = rate(results.filter((item) => item.split === 'holdout'));
const dev = rate(results.filter((item) => item.split === 'dev'));
const wrong = results.filter((item) => item.wrong.length > 0).length;
const offTopic = results.filter((item) => item.changedOffTopic).length;
const times = results
  .flatMap((item) => (item.ms === undefined ? [] : [item.ms]))
  .sort((a, b) => a - b);
const p95 = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))];
const count = (test: (item: Observed) => boolean) =>
  results.filter(test).length;
console.log(
  `\nBản nháp đúng: ${all.text} · dev ${dev.text} · giữ lại ${held.text} · lỗi chạy ${broken}`,
);
console.log(
  `Câu điền giá trị sai: ${wrong} · câu ngoài lề làm đổi bản nháp: ${offTopic}/${count((item) => item.offTopic)}`,
);
console.log(
  `Đọc câu: trung vị ${Math.round(times[Math.floor(times.length / 2)] ?? 0)} ms · p95 ${Math.round(p95 ?? 0)} ms`,
);
console.log(
  `Lối đi: ${(['nhanh', 'LLM', 'dự phòng', 'chặn'] as const).map((path) => `${path} ${count((item) => item.path === path)}`).join(' · ')}`,
);
console.log(
  `UNREADABLE: ${count((item) => item.unreadable)}/${results.length} · chặn kê đơn: ${count((item) => item.prescription)}`,
);
const passed =
  broken === 0 &&
  all.share >= 0.95 &&
  held.share >= 0.95 &&
  wrong === 0 &&
  offTopic === 0 &&
  (p95 ?? 0) <= 3_000;
console.log(passed ? 'ĐẠT ngưỡng' : 'CHƯA ĐẠT ngưỡng');
process.exit(passed ? 0 : 1);
