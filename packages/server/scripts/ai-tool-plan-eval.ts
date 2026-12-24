/**
 * Live evaluation of the tool-planning step with the real LLM provider.
 *
 *   pnpm --dir packages/server run test:tools [-- --runs 3] [--concurrency 4]
 *
 * Measures tool accuracy, cache-hit ratio, latency and the fallback
 * `capture.intent` baseline on the same fixed set of Vietnamese sentences.
 */
import 'reflect-metadata';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { parseArgs } from 'node:util';
import { ConfigService } from '@nestjs/config';
import {
  VOICE_TOOL_CASES,
  type VoiceToolTurn,
} from '../src/eval/voice-tools/voice-tool-cases.js';
import { planTurn } from '../src/modules/assistant/application/plan-turn.js';
import type { SessionContext } from '../src/modules/assistant/domain/follow-up.js';
import { DeepSeekProvider } from '../src/platform/ai-gateway/infrastructure/deepseek.provider.js';
import type { ContextSnapshot } from '../src/shared/context/context-snapshot.js';
import { toVietnamDateString } from '../src/shared/time/vietnam-time.js';
import { loadProjectEnv } from './load-env.js';

loadProjectEnv();
const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    runs: { type: 'string', default: '1' },
    concurrency: { type: 'string', default: '4' },
    debug: { type: 'boolean', default: false },
  },
});
const runs = Math.min(Math.max(Number(values.runs) || 1, 1), 10);
const concurrency = Math.min(Math.max(Number(values.concurrency) || 4, 1), 8);

const settings: Record<string, unknown> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (!/^\d+$/.test(value ?? '')) {
    settings[key] = value;
    continue;
  }
  settings[key] = Number(value);
  delete process.env[key];
}
settings.AI_TIMEOUT_MS = 60_000;
setDefaultAutoSelectFamilyAttemptTimeout(5_000);

const SNAPSHOT: ContextSnapshot = {
  version: 'context.v1',
  builtAt: new Date().toISOString(),
  household: {
    householdId: '00000000-0000-7000-8000-000000000001',
    provinceCode: '01',
    communeCode: '00004',
    goals: ['family_food'],
    sensitiveGroups: [],
  },
  farm: {
    id: 'farm-1',
    displayName: 'Vườn nhà',
    type: 'GARDEN',
    status: 'ACTIVE',
    isDefault: true,
    provinceCode: '01',
    communeCode: '00004',
    areaM2: 120,
    purpose: 'family_food',
    soilType: 'đất thịt',
    profileVersion: 1,
  },
  sites: [
    {
      id: 's1',
      farmId: 'farm-1',
      name: 'Luống 1',
      type: 'LUONG',
      areaM2: 60,
      status: 'ACTIVE',
    },
    {
      id: 's2',
      farmId: 'farm-1',
      name: 'Luống 2',
      type: 'LUONG',
      areaM2: 60,
      status: 'ACTIVE',
    },
  ],
  units: [
    {
      id: 'u1',
      siteId: 's1',
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
      catalogStatus: 'VERIFIED',
      variety: null,
      startDate: '2026-12-01',
      status: 'ACTIVE',
      areaM2: 60,
    },
    {
      id: 'u2',
      siteId: 's2',
      speciesId: 'CROP_WATER_SPINACH',
      speciesLabel: 'Rau muống',
      catalogStatus: 'VERIFIED',
      variety: null,
      startDate: '2026-12-01',
      status: 'ACTIVE',
      areaM2: 60,
    },
  ],
  events: [],
  carePlan: {
    available: true,
    policyVersion: 'care.test.v1',
    activePlan: { id: 'plan-1', unitId: 'u1', status: 'ACTIVE' },
    upcomingTasks: [
      {
        id: 'task-1',
        planId: 'plan-1',
        unitId: 'u1',
        title: 'Tưới nước',
        dueDate: '2026-12-24',
        status: 'PENDING',
      },
    ],
  },
  weather: { available: false, alerts: [] },
  safety: {
    available: true,
    policyVersion: 'safety.test.v1',
    windows: [],
    latestCheck: null,
  },
  refs: [],
  limits: {
    maxSites: 20,
    maxUnits: 20,
    maxEventsPerUnit: 5,
    maxEventsTotal: 20,
    eventWindowDays: 30,
    maxWeatherAlerts: 5,
    maxChars: 12000,
    maxEstimatedTokens: 3000,
    truncated: false,
  },
  size: { chars: 0, estimatedTokens: 0, truncated: false },
};

const INTENT_FOR_TOOL: Record<string, string[]> = {
  propose_care_log: ['log_care_event'],
  propose_input_application: ['record_input_application'],
  propose_harvest: ['record_harvest'],
  propose_planting: ['create_crop_planting'],
  propose_garden_profile: ['declare_farm_profile', 'update_farm_profile'],
  propose_household_profile: ['update_household_profile'],
  propose_reschedule: ['reschedule_care_task'],
  propose_unit_update: ['update_production_unit'],
  propose_care_plan: ['request_care_plan'],
  search_knowledge: ['ask_question'],
  read_weather: ['ask_question'],
  read_garden: ['ask_question'],
  read_schedule: ['ask_question'],
  check_harvest_safety: ['safety_check'],
  check_product: ['safety_check'],
  ask_user: ['uncertain'],
};

interface Observation {
  id: string;
  split: 'dev' | 'holdout';
  ok: boolean;
  forbidden: boolean;
  unitOk: boolean;
  notDoneRecorded: boolean;
  latencyMs: number;
  captureIntentOk: boolean;
  selected: string[];
  expected: string[];
  reasons: string[];
}

function sessionFor(turns: VoiceToolTurn[], upto: number): SessionContext {
  const messages: SessionContext['messages'] = [];
  turns.slice(0, upto).forEach((turn) => {
    messages.push({
      role: 'USER',
      content: turn.user,
      createdAt: new Date('2026-12-23T09:00:00.000Z'),
    });
    messages.push({
      role: 'ASSISTANT',
      content: turn.afterAssistant ?? 'Mình đã ghi nhận.',
      createdAt: new Date('2026-12-23T09:01:00.000Z'),
      ...(turn.focusUnitId
        ? {
            metadata: {
              focus: {
                unitId: turn.focusUnitId,
                at: '2026-12-23T08:59:00.000Z',
              },
            },
          }
        : {}),
    });
  });
  return { messages, diagnoses: [] };
}

async function main(): Promise<void> {
  const ai = new DeepSeekProvider(new ConfigService(settings));
  const usage = { input: 0, cached: 0 };
  const originalPlan = ai.plan.bind(ai);
  ai.plan = async (...args: Parameters<DeepSeekProvider['plan']>) => {
    const result = await originalPlan(...args);
    usage.input += result.usage?.inputTokens ?? 0;
    usage.cached += result.usage?.cachedInputTokens ?? 0;
    return result;
  };

  async function observe(
    id: string,
    split: 'dev' | 'holdout',
    turns: VoiceToolTurn[],
    turnIndex: number,
  ): Promise<Observation> {
    const turn = turns[turnIndex] as VoiceToolTurn;
    try {
      const started = performance.now();
      const plan = await planTurn({
        planner: ai,
        transcript: turn.user,
        modality: 'VOICE',
        snapshot: SNAPSHOT,
        session: sessionFor(turns, turnIndex),
        draft: null,
        auditContext: {
          requestId: `eval-${id}-${turnIndex}`,
          householdId: SNAPSHOT.household.householdId,
          policyVersion: 'eval.voice-tools.v1',
          kbVersion: 'none',
        },
        householdName: 'Hộ đánh giá',
        today: toVietnamDateString(new Date('2026-12-23T09:00:00.000Z')),
        now: new Date('2026-12-23T09:00:00.000Z'),
      });
      const latencyMs = performance.now() - started;
      const selectedSet = new Set(
        plan.audit
          .filter((entry) => entry.status === 'OK')
          .map((entry) => entry.tool),
      );
      if (plan.ask) selectedSet.add('ask_user');
      const selected = [...selectedSet];
      const expected = turn.expectedTools ?? [];
      const forbidden = turn.forbiddenTools ?? [];
      const ok =
        expected.every((tool) => selected.includes(tool)) &&
        forbidden.every((tool) => !selected.includes(tool));
      const unitOk =
        !turn.expectedUnit || plan.unit?.label === turn.expectedUnit;
      const notDoneRecorded =
        expected.includes('ask_user') &&
        selected.some((tool) => tool.startsWith('propose_'));
      let captureIntentOk = true;
      if (expected.length > 0) {
        const extraction = await ai.extract(turn.user);
        const primary = extraction.items[0]?.intent ?? 'uncertain';
        captureIntentOk = expected.some((tool) =>
          (INTENT_FOR_TOOL[tool] ?? []).includes(primary),
        );
      }
      return {
        id,
        split,
        ok,
        forbidden: forbidden.some((tool) => selected.includes(tool)),
        unitOk,
        notDoneRecorded,
        latencyMs,
        captureIntentOk,
        selected,
        expected,
        reasons: plan.audit
          .filter((entry) => entry.status === 'DROPPED')
          .map((entry) => `${entry.tool}:${entry.reason ?? ''}`),
      };
    } catch (error) {
      console.error(`lỗi ${id}:`, String(error).slice(0, 200));
      return {
        id,
        split,
        ok: false,
        forbidden: false,
        unitOk: false,
        notDoneRecorded: false,
        latencyMs: 0,
        captureIntentOk: false,
        selected: [],
        expected: turn.expectedTools ?? [],
        reasons: ['EXCEPTION'],
      };
    }
  }

  const tasks: Array<{
    id: string;
    split: 'dev' | 'holdout';
    turns: VoiceToolTurn[];
    index: number;
  }> = [];
  for (let run = 0; run < runs; run += 1) {
    for (const testCase of VOICE_TOOL_CASES) {
      for (let index = 0; index < testCase.turns.length; index += 1) {
        tasks.push({
          id: testCase.id,
          split: testCase.split,
          turns: testCase.turns,
          index,
        });
      }
    }
  }
  const observations: Observation[] = [];
  let cursor = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (cursor < tasks.length) {
        const task = tasks[cursor++] as (typeof tasks)[number];
        observations.push(
          await observe(task.id, task.split, task.turns, task.index),
        );
      }
    }),
  );

  const total = observations.length;
  const passed = observations.filter((item) => item.ok).length;
  const accuracy = total > 0 ? passed / total : 0;
  const forbidden = observations.filter((item) => item.forbidden).length;
  const notDone = observations.filter((item) => item.notDoneRecorded).length;
  const unitBad = observations.filter((item) => !item.unitOk).length;
  const captureOk = observations.filter((item) => item.captureIntentOk).length;
  const latencies = observations
    .map((item) => item.latencyMs)
    .sort((a, b) => a - b);
  const p95 =
    latencies[
      Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))
    ] ?? 0;
  const cacheRatio = usage.input > 0 ? usage.cached / usage.input : 0;
  if (values.debug) {
    for (const item of observations.filter((entry) => !entry.ok).slice(0, 40)) {
      console.log(
        `FAIL ${item.id} expected=${item.expected.join('+')} selected=${item.selected.join('+')} dropped=${item.reasons.join(',')}`,
      );
    }
  }
  const summarize = (split: 'dev' | 'holdout') => {
    const rows = observations.filter((item) => item.split === split);
    return rows.length > 0
      ? `${rows.filter((item) => item.ok).length}/${rows.length}`
      : '0/0';
  };
  console.log(`Số câu: ${VOICE_TOOL_CASES.length} · số lần chạy: ${runs}`);
  console.log(`Tổng: ${passed}/${total} (${(accuracy * 100).toFixed(1)}%)`);
  console.log(`dev: ${summarize('dev')} · holdout: ${summarize('holdout')}`);
  console.log(`capture.intent cùng bộ: ${captureOk}/${total}`);
  console.log(
    `p95: ${p95.toFixed(0)} ms · cache: ${(cacheRatio * 100).toFixed(1)}%`,
  );
  console.log(
    `việc chưa xảy ra bị ghi: ${notDone} · sai luống: ${unitBad} · chạm forbidden: ${forbidden}`,
  );
  const passedThresholds =
    accuracy >= 0.95 &&
    p95 <= 3000 &&
    notDone === 0 &&
    unitBad === 0 &&
    accuracy >= (total > 0 ? captureOk / total : 0);
  console.log(
    passedThresholds
      ? 'ĐẠT ngưỡng: chọn công cụ >=95%, p95 <=3s, không ghi việc chưa làm, không sai luống.'
      : 'HỎNG ngưỡng: xem các chỉ số trên trước khi bật route assistant.plan.',
  );
  process.exitCode = passedThresholds ? 0 : 1;
}

if (!process.env.AI_API_KEY || !process.env.AI_BASE_URL) {
  console.error(
    'Thiếu AI_API_KEY hoặc AI_BASE_URL: không chạy được bộ đo với LLM thật.',
  );
  process.exitCode = 1;
} else {
  await main();
}
