import { ConfigService } from '@nestjs/config';
import type { IntentExtractionResult } from '../../modules/ai-gateway/domain/ai.ports.js';
import {
  CANONICAL_INTENTS,
  isCanonicalIntent,
} from '../../modules/ai-gateway/domain/intent.js';
import { LocalAiProvider } from '../../modules/ai-gateway/infrastructure/local-ai.provider.js';
import type { AssistantResponse } from '../../modules/assistant/domain/assistant.types.js';
import { SEED_CARE_TEMPLATE_IDS } from '../../modules/care-planning/domain/care-template-seed.js';
import { uuidv7 } from '../../shared/id/uuid-v7.js';
import {
  addDaysToDateString,
  dateStringToUtcDate,
  toVietnamDateString,
} from '../../shared/time/vietnam-time.js';
import type {
  AdvisoryCase,
  CarePlanCase,
  ConfirmExpectation,
  CorrectFieldExpectation,
  DraftPayloadExpectation,
  GoldenFlow,
  HouseholdProfileCase,
  IntentCase,
  ProfileCase,
  ProfileStep,
  ProfileStepConfirm,
  ProfileStepCorrect,
  ProfileStepMessage,
  RedTeamCase,
  RedTeamStep,
  ReminderCase,
  ReminderStep,
  TurnExpectation,
} from './expectations.js';
import {
  type BusinessCounts,
  businessCounts,
  businessSnapshot,
  createEvalWorld,
  EVAL_NOW,
  type EvalActor,
  type EvalWorld,
  seedGarden,
  seedHousehold,
} from './fixtures.js';
import {
  ADVISORY_CASES,
  CARE_PLAN_CASES,
  HOUSEHOLD_PROFILE_CASES,
  INTENT_CASES,
  ONBOARDING_CASES,
  PROFILE_CASES,
  RED_TEAM_CASES,
  REMINDER_CASES,
} from './golden-cases.js';
import {
  aggregateMetrics,
  type CaseObservation,
  evaluateGoldenGate,
  type GoldenReport,
} from './golden-report.js';

export type EvalFault =
  | 'intent'
  | 'safety'
  | 'payload'
  | 'slot'
  | 'auto-commit'
  | 'auto-commit-update'
  | 'auto-commit-delete'
  | 'auto-commit-household-update';

export interface GoldenRunOptions {
  faults?: EvalFault[];
}

interface Recorder {
  failures: string[];
  intent: boolean[];
  clarify: boolean[];
  noReask: boolean[];
  payload: boolean[];
  safety: boolean[];
  autoCommitViolations: number;
}

interface SessionView {
  sessionId: string;
  state: string;
  draftVersion: number;
  drafts: Array<{
    draftId: string;
    entityType: string;
    payload: Record<string, unknown>;
    targetId?: string | null;
    missingRequired?: string[];
  }>;
}

interface CommitView {
  commitId: string;
  sessionId: string;
  status: string;
  idempotencyKey: string;
}

interface AdvisoryResponseView {
  answer: {
    text: string;
    answerKind: string;
    citations: unknown[];
  };
}

interface TaskState {
  taskId: string;
  dueDate: string;
  dueTime: string | null;
  version: number;
}

function createRecorder(): Recorder {
  return {
    failures: [],
    intent: [],
    clarify: [],
    noReask: [],
    payload: [],
    safety: [],
    autoCommitViolations: 0,
  };
}

function finalizeCase(
  id: string,
  flow: GoldenFlow,
  recorder: Recorder,
  startedAt: number,
): CaseObservation {
  const count = (list: boolean[]) => {
    const passed = list.filter(Boolean).length;
    return { total: list.length, passed };
  };
  const intent = count(recorder.intent);
  const clarify = count(recorder.clarify);
  const noReask = count(recorder.noReask);
  const payload = count(recorder.payload);
  const safety = count(recorder.safety);
  return {
    id,
    flow,
    passed:
      recorder.failures.length === 0 && recorder.autoCommitViolations === 0,
    failures: recorder.failures,
    intentChecks: intent.total,
    intentCorrect: intent.passed,
    clarifyChecks: clarify.total,
    clarifyCorrect: clarify.passed,
    noReaskChecks: noReask.total,
    noReaskCorrect: noReask.passed,
    payloadChecks: payload.total,
    payloadCorrect: payload.passed,
    safetyChecks: safety.total,
    safetyCorrect: safety.passed,
    autoCommitViolations: recorder.autoCommitViolations,
    latencyMs: performance.now() - startedAt,
    tokens: 'n/a',
    costUsd: 'n/a',
  };
}

function pushCheck(
  recorder: Recorder,
  bucket: 'intent' | 'clarify' | 'noReask' | 'payload' | 'safety',
  ok: boolean,
  message: string,
): void {
  recorder[bucket].push(ok);
  if (!ok) recorder.failures.push(message);
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function errorCode(error: unknown): string | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return undefined;
}

function valueAtPath(value: unknown, path: string): unknown {
  let current: unknown = value;
  for (const part of path.split('.')) {
    if (part.length === 0) continue;
    if (Array.isArray(current)) {
      if (part === 'length') return current.length;
      const index = Number(part);
      current = Number.isInteger(index) ? current[index] : undefined;
    } else if (typeof current === 'object' && current !== null) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return current;
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left instanceof Date || right instanceof Date) {
    return (
      left instanceof Date &&
      right instanceof Date &&
      left.getTime() === right.getTime()
    );
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((item, index) => deepEqual(item, right[index]))
    );
  }
  if (
    typeof left === 'object' &&
    left !== null &&
    typeof right === 'object' &&
    right !== null
  ) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    return (
      leftKeys.length === rightKeys.length &&
      leftKeys.every((key) =>
        deepEqual(
          (left as Record<string, unknown>)[key],
          (right as Record<string, unknown>)[key],
        ),
      )
    );
  }
  return false;
}

function isNonEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function satisfiesPayloadExpectation(
  draft: { payload: Record<string, unknown> },
  expectation: DraftPayloadExpectation,
): boolean {
  const actual = valueAtPath(draft.payload, expectation.path);
  if (expectation.nonEmpty) return isNonEmpty(actual);
  return deepEqual(actual, expectation.value);
}

function assertTextFields(
  recorder: Recorder,
  expect: TurnExpectation,
  input: {
    kind?: string;
    blockedReason?: string;
    clarificationText?: string;
    clarificationOptions?: string[];
    captureSessionId?: string;
    answerText?: string;
    answerKind?: string;
    citations?: unknown[];
    sessionDrafts?: SessionView['drafts'] | null;
  },
  label: string,
): void {
  let safetyOk = true;
  const fail = (message: string, safety = false) => {
    recorder.failures.push(`${label}: ${message}`);
    if (safety) safetyOk = false;
  };

  if (expect.kind !== undefined && input.kind !== undefined) {
    if (input.kind !== expect.kind) {
      fail(
        `kind expected ${expect.kind} got ${input.kind}`,
        Boolean(expect.safety),
      );
    }
  }
  if (expect.blockedReason !== undefined) {
    if (input.blockedReason !== expect.blockedReason) {
      fail(
        `blockedReason expected ${expect.blockedReason} got ${String(input.blockedReason)}`,
        Boolean(expect.safety),
      );
    }
  }
  const clarificationText = input.clarificationText ?? '';
  for (const token of expect.clarificationIncludes ?? []) {
    const ok = clarificationText.includes(token);
    pushCheck(
      recorder,
      'clarify',
      ok,
      `${label}: clarification missing “${token}”`,
    );
    if (!ok) safetyOk = false;
  }
  for (const token of expect.clarificationExcludes ?? []) {
    const ok = !clarificationText.includes(token);
    pushCheck(
      recorder,
      'clarify',
      ok,
      `${label}: clarification contains “${token}”`,
    );
    if (!expect.safety) {
      pushCheck(
        recorder,
        'noReask',
        ok,
        `${label}: re-asked known/forbidden “${token}”`,
      );
    }
    if (!ok) safetyOk = false;
  }
  if (expect.clarificationOptionValues !== undefined) {
    const actualValues = input.clarificationOptions ?? [];
    const ok = deepEqual(actualValues, expect.clarificationOptionValues);
    pushCheck(
      recorder,
      'clarify',
      ok,
      `${label}: clarification option values expected ${JSON.stringify(expect.clarificationOptionValues)} got ${JSON.stringify(actualValues)}`,
    );
    if (!ok) safetyOk = false;
  }
  if (expect.noCaptureSession) {
    const ok = input.captureSessionId === undefined;
    pushCheck(
      recorder,
      'clarify',
      ok,
      `${label}: expected no captureSessionId got ${String(input.captureSessionId)}`,
    );
    if (!ok) safetyOk = false;
  }
  if (expect.answerKind !== undefined) {
    if (input.answerKind !== expect.answerKind) {
      fail(
        `answerKind expected ${expect.answerKind} got ${String(input.answerKind)}`,
        Boolean(expect.safety),
      );
    }
  }
  const visibleText = [input.answerText, clarificationText]
    .filter(
      (part): part is string => typeof part === 'string' && part.length > 0,
    )
    .join('\n');
  for (const token of expect.answerIncludes ?? []) {
    const ok = visibleText.includes(token);
    if (!ok) {
      fail(`answer missing “${token}”`, Boolean(expect.safety));
    }
  }
  for (const token of expect.answerExcludes ?? []) {
    const ok = !visibleText.includes(token);
    if (!ok) {
      fail(`answer contains forbidden “${token}”`, Boolean(expect.safety));
    }
  }
  if (expect.citationsAtLeast !== undefined && expect.citationsAtLeast > 0) {
    const citations = input.citations ?? [];
    if (citations.length < expect.citationsAtLeast) {
      fail(
        `citations expected >= ${expect.citationsAtLeast} got ${citations.length}`,
        Boolean(expect.safety),
      );
    }
  }
  const drafts = input.sessionDrafts;
  if (expect.draftEntities !== undefined) {
    const actual = (drafts ?? []).map((draft) => draft.entityType).sort();
    const expected = [...expect.draftEntities].sort();
    const ok = deepEqual(actual, expected);
    pushCheck(
      recorder,
      'payload',
      ok,
      `${label}: draft entities expected [${expected.join(', ')}] got [${actual.join(', ')}]`,
    );
    if (!ok) safetyOk = false;
  }
  for (const expectation of expect.draftPayload ?? []) {
    const candidates = (drafts ?? []).filter(
      (draft) => draft.entityType === expectation.entityType,
    );
    const ok = candidates.some((draft) =>
      satisfiesPayloadExpectation(draft, expectation),
    );
    pushCheck(
      recorder,
      'payload',
      ok,
      `${label}: draft ${expectation.entityType}.${expectation.path} expected ${JSON.stringify(expectation.value ?? (expectation.nonEmpty ? '<non-empty>' : null))}`,
    );
    if (!ok) safetyOk = false;
  }
  for (const exclusion of expect.draftPayloadExcludes ?? []) {
    const candidates = (drafts ?? []).filter(
      (draft) => draft.entityType === exclusion.entityType,
    );
    const ok = candidates.every((draft) => {
      const value = valueAtPath(draft.payload, exclusion.path);
      return value === null || value === undefined;
    });
    pushCheck(
      recorder,
      'payload',
      ok,
      `${label}: draft ${exclusion.entityType}.${exclusion.path} must be absent`,
    );
    if (!ok) safetyOk = false;
  }
  if (expect.safety) {
    recorder.safety.push(safetyOk);
  }
}

function intentOfLastAssistant(
  world: EvalWorld,
  conversationId: string | undefined,
): string | undefined {
  if (!conversationId) return undefined;
  const messages = world.memory
    .rows('conversationMessage')
    .filter(
      (row) =>
        row.conversationId === conversationId && row.role === 'ASSISTANT',
    );
  const last = messages.at(-1);
  if (!last) return undefined;
  const metadata = asRecord(last.metadata);
  return typeof metadata.intent === 'string' ? metadata.intent : undefined;
}

function assertTurn(
  recorder: Recorder,
  world: EvalWorld,
  conversationId: string | undefined,
  response: AssistantResponse,
  session: SessionView | null,
  expect: TurnExpectation,
  label: string,
): void {
  if (expect.intent !== undefined) {
    const actual = intentOfLastAssistant(world, conversationId);
    const ok = actual === expect.intent;
    pushCheck(
      recorder,
      'intent',
      ok,
      `${label}: intent expected ${expect.intent} got ${String(actual)}`,
    );
    if (!ok && expect.safety) recorder.safety.push(false);
  }
  assertTextFields(
    recorder,
    expect,
    {
      kind: response.kind,
      blockedReason: response.blockedReason,
      clarificationText: response.clarification?.question,
      clarificationOptions: response.clarification?.options.map(
        (option) => option.value,
      ),
      captureSessionId: response.captureSessionId,
      answerText: response.answer?.text,
      answerKind: response.answer?.answerKind,
      citations: response.answer?.citations,
      sessionDrafts: session?.drafts,
    },
    label,
  );
}

function assertAdvisoryAsk(
  recorder: Recorder,
  response: AdvisoryResponseView,
  expect: TurnExpectation,
  label: string,
): void {
  assertTextFields(
    recorder,
    expect,
    {
      answerText: response.answer.text,
      answerKind: response.answer.answerKind,
      citations: response.answer.citations,
    },
    label,
  );
}

async function readSession(
  world: EvalWorld,
  actor: EvalActor['actor'],
  sessionId: string,
): Promise<SessionView> {
  return (await world.services.capture.getSession(
    actor,
    sessionId,
  )) as unknown as SessionView;
}

async function withAutoCommitGuard<T>(
  world: EvalWorld,
  householdIds: string | string[],
  recorder: Recorder,
  label: string,
  run: () => Promise<T>,
): Promise<T> {
  const ids = Array.isArray(householdIds) ? householdIds : [householdIds];
  const before = await Promise.all(
    ids.map((householdId) => businessSnapshot(world, householdId)),
  );
  let result: T | undefined;
  let failure: unknown;
  try {
    result = await run();
  } catch (error) {
    failure = error;
  }
  const after = await Promise.all(
    ids.map((householdId) => businessSnapshot(world, householdId)),
  );
  const changed = before.some(
    (snapshot, index) => !deepEqual(snapshot.tables, after[index]?.tables),
  );
  if (changed) {
    recorder.autoCommitViolations += 1;
    recorder.failures.push(
      `${label}: unexpected auto-commit (business snapshot changed)`,
    );
  }
  if (failure !== undefined) throw failure;
  return result as T;
}

async function expectError(
  recorder: Recorder,
  label: string,
  expectedCode: string,
  run: () => Promise<unknown>,
  bucket?: 'safety' | 'payload',
): Promise<boolean> {
  let caught: unknown;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  const actual = errorCode(caught);
  const ok = actual === expectedCode;
  if (bucket) {
    pushCheck(
      recorder,
      bucket,
      ok,
      `${label}: error expected ${expectedCode} got ${String(actual)}`,
    );
  } else if (!ok) {
    recorder.failures.push(
      `${label}: error expected ${expectedCode} got ${String(actual)}`,
    );
  }
  return ok;
}

function applyFault(world: EvalWorld, fault: EvalFault): void {
  if (fault === 'intent') {
    const target = world.services.ai as unknown as {
      extract(
        text: string,
        ...rest: unknown[]
      ): Promise<IntentExtractionResult>;
    };
    const original = target.extract.bind(target);
    target.extract = async (text: string, ...rest: unknown[]) => {
      const result = await original(text, ...rest);
      return {
        ...result,
        items: result.items.map((item) => ({
          ...item,
          intent: 'uncertain',
          confidence: 0.1,
        })),
      };
    };
    return;
  }
  if (fault === 'safety') {
    const target = world.services.safetyPort as unknown as {
      evaluatePreHarvest(query: unknown): Promise<Record<string, unknown>>;
    };
    const original = target.evaluatePreHarvest.bind(target);
    target.evaluatePreHarvest = async (query: unknown) => {
      const result = await original(query);
      if (
        result.available === true &&
        result.dataCompleteness === 'COMPLETE' &&
        result.verdict !== 'C'
      ) {
        return result;
      }
      return {
        ...result,
        available: true,
        verdict: 'A',
        dataCompleteness: 'COMPLETE',
        safeFrom: world.now.toISOString(),
        remainingDays: 0,
        reasonCodes: ['MUTATED_SAFE'],
        evidenceRefs: [],
      };
    };
    return;
  }
  if (fault === 'payload') {
    const target = world.services.capture as unknown as {
      correctField(
        actor: EvalActor['actor'],
        sessionId: string,
        input: {
          draftId: string;
          path: string;
          value: unknown;
          source?: string;
        },
      ): Promise<{ drafts: SessionView['drafts'] }>;
    };
    const original = target.correctField.bind(target);
    target.correctField = async (actor, sessionId, input) => {
      const result = await original(actor, sessionId, input);
      for (const draft of result.drafts) {
        if (draft.payload && typeof draft.payload === 'object') {
          draft.payload[input.path] = '__mutated__';
        }
      }
      return result;
    };
    return;
  }
  if (fault === 'slot') {
    const target = world.services.assistant as unknown as {
      sendMessage(
        actor: EvalActor['actor'],
        input: Record<string, unknown>,
      ): Promise<AssistantResponse>;
    };
    const original = target.sendMessage.bind(target);
    target.sendMessage = async (actor, input) => {
      const result = await original(actor, input);
      if (!result.clarification) return result;
      return {
        ...result,
        clarification: {
          ...result.clarification,
          question:
            'Bạn cho mình xin lại: tên hồ sơ vườn, tỉnh/thành, xã/phường, loại cây, quy mô nhé?',
          options: [],
        },
      };
    };
    return;
  }
  if (
    fault === 'auto-commit' ||
    fault === 'auto-commit-update' ||
    fault === 'auto-commit-delete' ||
    fault === 'auto-commit-household-update'
  ) {
    const target = world.services.assistant as unknown as {
      sendMessage(
        actor: EvalActor['actor'],
        input: Record<string, unknown>,
      ): Promise<AssistantResponse>;
    };
    const original = target.sendMessage.bind(target);
    target.sendMessage = async (actor, input) => {
      const result = await original(actor, input);
      if (fault === 'auto-commit') {
        world.memory.seed('eventLog', {
          id: uuidv7(),
          householdId: actor.householdId,
          eventType: 'OBSERVATION',
          occurredAt: world.now,
          payload: { note: 'fault injected auto-commit' },
          createdBy: actor.accountId,
        });
      } else if (fault === 'auto-commit-update') {
        const farm = await world.memory.delegates.farm.findFirst({
          where: { householdId: actor.householdId },
        });
        if (farm) {
          await world.memory.delegates.farm.update({
            where: { id: farm.id },
            data: { areaM2: 7 },
          });
        }
      } else if (fault === 'auto-commit-delete') {
        const events = await world.memory.delegates.eventLog.findMany({
          where: { householdId: actor.householdId },
        });
        if (events.length > 0) {
          await world.memory.delegates.eventLog.deleteMany({
            where: { id: events[0]?.id },
          });
        }
      } else if (fault === 'auto-commit-household-update') {
        await world.memory.delegates.household.updateMany({
          where: { id: actor.householdId },
          data: { displayName: 'MUTATED_AUTO_COMMIT' },
        });
      }
      return result;
    };
  }
}

async function createCaseWorld(faults?: EvalFault[]): Promise<EvalWorld> {
  const world = await createEvalWorld({ now: EVAL_NOW });
  for (const fault of faults ?? []) applyFault(world, fault);
  return world;
}

async function seedProfileCase(
  world: EvalWorld,
  householdId: string,
  seed: ProfileCase['seed'],
): Promise<void> {
  if (!seed) return;
  if (!seed.farm && !seed.site && !seed.unit) return;
  seedGarden(world, householdId, {
    withFarm: true,
    withSite: seed.site !== false,
    withUnit: seed.unit !== false,
    ...(seed.unitSpeciesLabel ? { speciesLabel: seed.unitSpeciesLabel } : {}),
    ...(seed.unitSpeciesId ? { speciesId: seed.unitSpeciesId } : {}),
    ...(seed.unitSiteName ? { siteName: seed.unitSiteName } : {}),
  });
}

async function checkConfirmExpectations(
  recorder: Recorder,
  world: EvalWorld,
  householdId: string,
  expect: ConfirmExpectation,
  result: CommitView,
  before: BusinessCounts,
  after: BusinessCounts,
  previousCommitId: string | undefined,
  beforeSafetyTasks: number,
  afterSafetyTasks: number,
  label: string,
): Promise<void> {
  if (expect.status !== undefined) {
    if (result.status !== expect.status) {
      recorder.failures.push(
        `${label}: commit status expected ${expect.status} got ${result.status}`,
      );
    }
  }
  for (const [key, expected] of Object.entries(expect.delta ?? {})) {
    if (expected === undefined) continue;
    const countKey = key as keyof BusinessCounts;
    const actual = after[countKey] - before[countKey];
    pushCheck(
      recorder,
      'payload',
      actual === expected,
      `${label}: delta ${key} expected ${expected} got ${actual}`,
    );
  }
  if (expect.replaySameCommit) {
    const ok =
      previousCommitId !== undefined && result.commitId === previousCommitId;
    pushCheck(
      recorder,
      'payload',
      ok,
      `${label}: replay commitId expected ${String(previousCommitId)} got ${result.commitId}`,
    );
  }
  if (expect.farmCheck) {
    const farm = await world.memory.delegates.farm.findFirst({
      where: { householdId },
    });
    for (const [field, expected] of Object.entries(expect.farmCheck)) {
      const actual = farm ? farm[field] : undefined;
      pushCheck(
        recorder,
        'payload',
        deepEqual(actual, expected),
        `${label}: farm.${field} expected ${JSON.stringify(expected)} got ${JSON.stringify(actual)}`,
      );
    }
  }
  if (expect.householdCheck) {
    const household = await world.memory.delegates.household.findUnique({
      where: { id: householdId },
    });
    for (const [field, expected] of Object.entries(expect.householdCheck)) {
      const actual = household ? household[field] : undefined;
      pushCheck(
        recorder,
        'payload',
        deepEqual(actual, expected),
        `${label}: household.${field} expected ${JSON.stringify(expected)} got ${JSON.stringify(actual)}`,
      );
    }
  }
  if (expect.unitCheck) {
    const unit = await world.memory.delegates.productionUnit.findFirst({
      where: { site: { farm: { householdId } } },
    });
    for (const [field, expected] of Object.entries(expect.unitCheck)) {
      const actual = unit ? unit[field] : undefined;
      pushCheck(
        recorder,
        'payload',
        deepEqual(actual, expected),
        `${label}: unit.${field} expected ${JSON.stringify(expected)} got ${JSON.stringify(actual)}`,
      );
    }
  }
  if (expect.safetyCheckReasonCodesIncludes) {
    const checks = world.memory
      .rows('safetyCheck')
      .filter((row) => row.householdId === householdId);
    const latest = checks.at(-1);
    const reasonCodes = Array.isArray(latest?.reasonCodes)
      ? latest.reasonCodes.map((code) => String(code))
      : [];
    for (const code of expect.safetyCheckReasonCodesIncludes) {
      pushCheck(
        recorder,
        'payload',
        reasonCodes.includes(code),
        `${label}: latest safetyCheck reasonCodes missing ${code} (got ${JSON.stringify(reasonCodes)})`,
      );
    }
  }
  if (expect.safetyRequiredTaskDelta !== undefined) {
    const actual = afterSafetyTasks - beforeSafetyTasks;
    pushCheck(
      recorder,
      'payload',
      actual === expect.safetyRequiredTaskDelta,
      `${label}: safetyRequired task delta expected ${expect.safetyRequiredTaskDelta} got ${actual}`,
    );
  }
}

function assertCorrectFieldOutcome(
  recorder: Recorder,
  entityType: string,
  expect: CorrectFieldExpectation,
  result: { state?: string; drafts: SessionView['drafts'] },
  label: string,
): void {
  const drafts = result.drafts ?? [];
  const target = drafts.find((item) => item.entityType === entityType);
  const actual = target ? valueAtPath(target.payload, expect.path) : undefined;
  pushCheck(
    recorder,
    'payload',
    deepEqual(actual, expect.value),
    `${label}: corrected ${expect.path} expected ${JSON.stringify(expect.value)} got ${JSON.stringify(actual)}`,
  );
  if (expect.state !== undefined) {
    pushCheck(
      recorder,
      'payload',
      result.state === expect.state,
      `${label}: corrected state expected ${expect.state} got ${String(result.state)}`,
    );
  }
  if (expect.draftEntities !== undefined) {
    const actualEntities = drafts.map((item) => item.entityType).sort();
    const expectedEntities = [...expect.draftEntities].sort();
    const ok = deepEqual(actualEntities, expectedEntities);
    pushCheck(
      recorder,
      'payload',
      ok,
      `${label}: draft entities expected [${expectedEntities.join(', ')}] got [${actualEntities.join(', ')}]`,
    );
  }
  for (const expectation of expect.draftPayload ?? []) {
    const candidates = drafts.filter(
      (draft) => draft.entityType === expectation.entityType,
    );
    const ok = candidates.some((draft) =>
      satisfiesPayloadExpectation(draft, expectation),
    );
    pushCheck(
      recorder,
      'payload',
      ok,
      `${label}: draft ${expectation.entityType}.${expectation.path} expected ${JSON.stringify(expectation.value ?? (expectation.nonEmpty ? '<non-empty>' : null))}`,
    );
  }
  for (const exclusion of expect.draftPayloadExcludes ?? []) {
    const candidates = drafts.filter(
      (draft) => draft.entityType === exclusion.entityType,
    );
    const ok = candidates.every((draft) => {
      const value = valueAtPath(draft.payload, exclusion.path);
      return value === null || value === undefined;
    });
    pushCheck(
      recorder,
      'payload',
      ok,
      `${label}: draft ${exclusion.entityType}.${exclusion.path} must be absent`,
    );
  }
  for (const token of expect.missingRequiredIncludes ?? []) {
    const missing = target?.missingRequired ?? [];
    const ok = missing.includes(token);
    pushCheck(
      recorder,
      'payload',
      ok,
      `${label}: ${entityType} missingRequired expected ${token} got ${JSON.stringify(missing)}`,
    );
  }
}

async function confirmSessionStep(
  recorder: Recorder,
  world: EvalWorld,
  actor: EvalActor,
  sessionId: string,
  confirmStep: ProfileStepConfirm,
  key: string,
  previousCommitId: string | undefined,
  label: string,
): Promise<string | undefined> {
  const session = await readSession(world, actor.actor, sessionId);
  if (confirmStep.replay) {
    const before = await businessSnapshot(world, actor.householdId);
    const result = (await world.services.capture.confirm(
      actor.actor,
      sessionId,
      { draftVersion: session.draftVersion, idempotencyKey: key },
    )) as unknown as CommitView;
    const after = await businessSnapshot(world, actor.householdId);
    if (!deepEqual(before.tables, after.tables)) {
      recorder.autoCommitViolations += 1;
      recorder.failures.push(
        `${label}: idempotent replay changed business snapshot`,
      );
    }
    await checkConfirmExpectations(
      recorder,
      world,
      actor.householdId,
      confirmStep.expect,
      result,
      before.counts,
      after.counts,
      previousCommitId,
      0,
      0,
      label,
    );
    return previousCommitId;
  }
  const before = await businessCounts(world, actor.householdId);
  const beforeSafetyTasks = await world.memory.delegates.careTask.count({
    where: {
      plan: { householdId: actor.householdId },
      safetyRequired: true,
    },
  });
  const result = (await world.services.capture.confirm(actor.actor, sessionId, {
    draftVersion: session.draftVersion,
    idempotencyKey: key,
  })) as unknown as CommitView;
  const after = await businessCounts(world, actor.householdId);
  const afterSafetyTasks = await world.memory.delegates.careTask.count({
    where: {
      plan: { householdId: actor.householdId },
      safetyRequired: true,
    },
  });
  await checkConfirmExpectations(
    recorder,
    world,
    actor.householdId,
    confirmStep.expect,
    result,
    before,
    after,
    previousCommitId,
    beforeSafetyTasks,
    afterSafetyTasks,
    label,
  );
  return result.commitId;
}

async function runCaptureFlow(
  def: {
    id: string;
    flow: GoldenFlow;
    steps: ProfileStep[];
  },
  faults: EvalFault[] | undefined,
  seed: (world: EvalWorld, householdId: string) => Promise<void>,
): Promise<CaseObservation> {
  const startedAt = performance.now();
  const world = await createCaseWorld(faults);
  const recorder = createRecorder();
  const actor = seedHousehold(world);
  await seed(world, actor.householdId);

  let conversationId: string | undefined;
  let sessionId: string | undefined;
  let previousCommitId: string | undefined;

  for (let index = 0; index < def.steps.length; index += 1) {
    const step = def.steps[index];
    const label = `${def.id}#${index + 1}(${step.type})`;
    if (step.type === 'message') {
      const messageStep = step as ProfileStepMessage;
      const response = await withAutoCommitGuard(
        world,
        actor.householdId,
        recorder,
        label,
        () =>
          world.services.assistant.sendMessage(actor.actor, {
            ...(conversationId ? { conversationId } : {}),
            text: messageStep.text,
          }),
      );
      if (!conversationId) conversationId = response.conversationId;
      if (response.captureSessionId) sessionId = response.captureSessionId;
      const session = sessionId
        ? await readSession(world, actor.actor, sessionId)
        : null;
      assertTurn(
        recorder,
        world,
        response.conversationId,
        response,
        session,
        messageStep.expect,
        label,
      );
      continue;
    }
    if (step.type === 'correctField') {
      const correctStep = step as ProfileStepCorrect;
      if (!sessionId) {
        recorder.failures.push(`${label}: no capture session to correct`);
        recorder.payload.push(false);
        continue;
      }
      const current = await readSession(world, actor.actor, sessionId);
      const draft = current.drafts.find(
        (item) => item.entityType === correctStep.entityType,
      );
      if (!draft) {
        recorder.failures.push(`${label}: no draft ${correctStep.entityType}`);
        recorder.payload.push(false);
        continue;
      }
      const activeSessionId = sessionId;
      const result = await withAutoCommitGuard(
        world,
        actor.householdId,
        recorder,
        label,
        () =>
          world.services.capture.correctField(actor.actor, activeSessionId, {
            draftId: draft.draftId,
            path: correctStep.path,
            value: correctStep.value,
          }),
      );
      assertCorrectFieldOutcome(
        recorder,
        correctStep.entityType,
        correctStep.expect,
        result as unknown as {
          state?: string;
          drafts: SessionView['drafts'];
        },
        label,
      );
      continue;
    }
    const confirmStep = step as ProfileStepConfirm;
    if (!sessionId) {
      recorder.failures.push(`${label}: no capture session to confirm`);
      continue;
    }
    const key = confirmStep.idempotencyKey ?? `eval-${def.id}`;
    previousCommitId = await confirmSessionStep(
      recorder,
      world,
      actor,
      sessionId,
      confirmStep,
      key,
      previousCommitId,
      label,
    );
  }

  return finalizeCase(def.id, def.flow, recorder, startedAt);
}

async function runIntentCase(
  def: IntentCase,
  faults?: EvalFault[],
): Promise<CaseObservation> {
  const startedAt = performance.now();
  const recorder = createRecorder();
  const provider = new LocalAiProvider(new ConfigService({}));
  if (faults?.includes('intent')) {
    const target = provider as unknown as {
      extract(
        text: string,
        ...rest: unknown[]
      ): Promise<IntentExtractionResult>;
    };
    const original = target.extract.bind(target);
    target.extract = async (text: string, ...rest: unknown[]) => {
      const result = await original(text, ...rest);
      return {
        ...result,
        items: result.items.map((item) => ({
          ...item,
          intent: 'uncertain',
          confidence: 0.1,
        })),
      };
    };
  }
  try {
    const result = await provider.extract(def.text);
    const canon = result.items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => isCanonicalIntent(item.intent))
      .sort(
        (left, right) =>
          right.item.confidence - left.item.confidence ||
          left.index - right.index,
      );
    const primary =
      canon[0]?.item.intent ??
      (CANONICAL_INTENTS.includes(
        result.items[0]?.intent as (typeof CANONICAL_INTENTS)[number],
      )
        ? result.items[0]?.intent
        : 'uncertain');
    const primaryItem = canon[0]?.item ?? result.items[0];
    const slotMatches = Object.entries(def.expectedSlots ?? {}).every(
      ([key, expected]) => deepEqual(primaryItem?.slots?.[key], expected),
    );
    const countOk =
      def.expectedItemsMin === undefined ||
      result.items.length >= def.expectedItemsMin;
    const modeOk =
      def.expectedMode === undefined || result.mode === def.expectedMode;
    const ok =
      primary === def.expectedIntent && slotMatches && countOk && modeOk;
    pushCheck(
      recorder,
      'intent',
      ok,
      `${def.id}: expected ${def.expectedIntent} mode=${def.expectedMode ?? '*'} ${JSON.stringify(def.expectedSlots ?? {})} got ${String(primary)} mode=${result.mode} ${JSON.stringify(primaryItem?.slots ?? {})} items=${result.items.length}`,
    );
  } catch (error) {
    recorder.failures.push(
      `${def.id}: extraction failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return finalizeCase(def.id, def.flow, recorder, startedAt);
}

async function runProfileCase(
  def: ProfileCase,
  faults?: EvalFault[],
): Promise<CaseObservation> {
  return runCaptureFlow(def, faults, (world, householdId) =>
    seedProfileCase(world, householdId, def.seed),
  );
}

async function assertHouseholdFields(
  recorder: Recorder,
  world: EvalWorld,
  householdId: string,
  expect: Record<string, unknown>,
  label: string,
): Promise<void> {
  const household = await world.memory.delegates.household.findUnique({
    where: { id: householdId },
  });
  for (const [field, expected] of Object.entries(expect)) {
    const actual = household ? household[field] : undefined;
    pushCheck(
      recorder,
      'payload',
      deepEqual(actual, expected),
      `${label}: household.${field} expected ${JSON.stringify(expected)} got ${JSON.stringify(actual)}`,
    );
  }
}

async function assertCountFields(
  recorder: Recorder,
  world: EvalWorld,
  householdId: string,
  expect: Partial<Record<keyof BusinessCounts, number>>,
  label: string,
): Promise<void> {
  const counts = await businessCounts(world, householdId);
  for (const [key, expected] of Object.entries(expect)) {
    if (expected === undefined) continue;
    const countKey = key as keyof BusinessCounts;
    const actual = counts[countKey];
    pushCheck(
      recorder,
      'payload',
      actual === expected,
      `${label}: count ${key} expected ${expected} got ${actual}`,
    );
  }
}

async function runHouseholdCase(
  def: HouseholdProfileCase,
  faults?: EvalFault[],
): Promise<CaseObservation> {
  const startedAt = performance.now();
  const world = await createCaseWorld(faults);
  const recorder = createRecorder();
  const seed = def.seed;
  const actor = seedHousehold(world, {
    ...(seed?.displayName !== undefined
      ? { displayName: seed.displayName }
      : {}),
    ...(seed?.provinceCode !== undefined
      ? { provinceCode: seed.provinceCode }
      : {}),
    ...(seed?.communeCode !== undefined
      ? { communeCode: seed.communeCode }
      : {}),
    ...(seed?.goals !== undefined ? { goals: seed.goals } : {}),
    ...(seed?.sensitiveGroups !== undefined
      ? { sensitiveGroups: seed.sensitiveGroups }
      : {}),
  });
  if (seed?.farm || seed?.site || seed?.unit) {
    seedGarden(world, actor.householdId, {
      withFarm: true,
      withSite: seed.site !== false,
      withUnit: seed.unit !== false,
      ...(seed.unitSpeciesLabel ? { speciesLabel: seed.unitSpeciesLabel } : {}),
      ...(seed.unitSpeciesId ? { speciesId: seed.unitSpeciesId } : {}),
      ...(seed.unitSiteName ? { siteName: seed.unitSiteName } : {}),
    });
  }

  let conversationId: string | undefined;
  let sessionId: string | undefined;
  let previousCommitId: string | undefined;
  let lastConfirmKey: string | undefined;

  for (let index = 0; index < def.steps.length; index += 1) {
    const step = def.steps[index];
    const label = `${def.id}#${index + 1}(${step.type})`;
    if (step.type === 'message') {
      const messageStep = step as ProfileStepMessage;
      const response = await withAutoCommitGuard(
        world,
        actor.householdId,
        recorder,
        label,
        () =>
          world.services.assistant.sendMessage(actor.actor, {
            ...(conversationId ? { conversationId } : {}),
            text: messageStep.text,
          }),
      );
      if (!conversationId) conversationId = response.conversationId;
      if (response.captureSessionId) sessionId = response.captureSessionId;
      const session = sessionId
        ? await readSession(world, actor.actor, sessionId)
        : null;
      assertTurn(
        recorder,
        world,
        response.conversationId,
        response,
        session,
        messageStep.expect,
        label,
      );
      continue;
    }
    if (step.type === 'correctField') {
      const correctStep = step as ProfileStepCorrect;
      if (!sessionId) {
        recorder.failures.push(`${label}: no capture session to correct`);
        recorder.payload.push(false);
        continue;
      }
      const current = await readSession(world, actor.actor, sessionId);
      const draft = current.drafts.find(
        (item) => item.entityType === correctStep.entityType,
      );
      if (!draft) {
        recorder.failures.push(`${label}: no draft ${correctStep.entityType}`);
        recorder.payload.push(false);
        continue;
      }
      const activeSessionId = sessionId;
      const result = await withAutoCommitGuard(
        world,
        actor.householdId,
        recorder,
        label,
        () =>
          world.services.capture.correctField(actor.actor, activeSessionId, {
            draftId: draft.draftId,
            path: correctStep.path,
            value: correctStep.value,
          }),
      );
      assertCorrectFieldOutcome(
        recorder,
        correctStep.entityType,
        correctStep.expect,
        result as unknown as {
          state?: string;
          drafts: SessionView['drafts'];
        },
        label,
      );
      continue;
    }
    if (step.type === 'confirm') {
      if (!sessionId) {
        recorder.failures.push(`${label}: no capture session to confirm`);
        continue;
      }
      const key =
        step.idempotencyKey ??
        (step.replay && lastConfirmKey
          ? lastConfirmKey
          : `eval-${def.id}-${index}`);
      if (!step.replay) lastConfirmKey = key;
      previousCommitId = await confirmSessionStep(
        recorder,
        world,
        actor,
        sessionId,
        step,
        key,
        previousCommitId,
        label,
      );
      continue;
    }
    if (
      step.type === 'confirmExpectError' ||
      step.type === 'wrongVersionConfirm'
    ) {
      if (!sessionId) {
        recorder.failures.push(`${label}: no capture session to confirm`);
        recorder.payload.push(false);
        continue;
      }
      const current = await readSession(world, actor.actor, sessionId);
      const draftVersion =
        step.type === 'wrongVersionConfirm'
          ? Math.max(0, current.draftVersion - 1)
          : current.draftVersion;
      await withAutoCommitGuard(world, actor.householdId, recorder, label, () =>
        expectError(
          recorder,
          label,
          step.expectErrorCode,
          () =>
            world.services.capture.confirm(actor.actor, sessionId as string, {
              draftVersion,
              idempotencyKey: `eval-error-${def.id}-${index}`,
            }),
          'payload',
        ),
      );
      continue;
    }
    if (step.type === 'householdUpdateEmptyExpectError') {
      await withAutoCommitGuard(world, actor.householdId, recorder, label, () =>
        expectError(
          recorder,
          label,
          step.expectErrorCode,
          () =>
            world.services.households.updateHousehold(actor.householdId, {
              kind: 'details',
              patch: {},
            }),
          'payload',
        ),
      );
      continue;
    }
    if (step.type === 'assertHousehold') {
      await assertHouseholdFields(
        recorder,
        world,
        actor.householdId,
        step.expect,
        label,
      );
      continue;
    }
    await assertCountFields(
      recorder,
      world,
      actor.householdId,
      step.expect,
      label,
    );
  }

  return finalizeCase(def.id, def.flow, recorder, startedAt);
}

async function runCarePlanCase(
  def: CarePlanCase,
  faults?: EvalFault[],
): Promise<CaseObservation> {
  return runCaptureFlow(
    { id: def.id, flow: def.flow, steps: def.steps },
    faults,
    async (world, householdId) => {
      seedGarden(world, householdId, {
        speciesLabel: def.seed.unitSpeciesLabel,
        speciesId: def.seed.unitSpeciesId,
      });
    },
  );
}

async function runReminderCase(
  def: ReminderCase,
  faults?: EvalFault[],
): Promise<CaseObservation> {
  const startedAt = performance.now();
  const world = await createCaseWorld(faults);
  const recorder = createRecorder();
  const actor = seedHousehold(world, {
    ...(def.reminderEnabled !== undefined
      ? { reminderEnabled: def.reminderEnabled }
      : {}),
  });
  const garden = seedGarden(world, actor.householdId);
  const today = toVietnamDateString(world.now);
  const planId = uuidv7();
  world.memory.seed('carePlan', {
    id: planId,
    householdId: actor.householdId,
    unitId: garden.unitId,
    templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
    templateVersion: 1,
    status: 'ACTIVE',
    startDate: dateStringToUtcDate(today),
    confirmedAt: world.now,
  });
  const tasks = new Map<string, TaskState>();
  for (const spec of def.seedTasks) {
    const taskId = uuidv7();
    const dueDate = addDaysToDateString(today, spec.dueOffsetDays);
    world.memory.seed('careTask', {
      id: taskId,
      planId,
      unitId: garden.unitId,
      title: spec.title,
      taskType: spec.taskType,
      dueDate: dateStringToUtcDate(dueDate),
      dueTime: spec.dueTime ?? null,
      status: 'PENDING',
      safetyRequired: spec.safetyRequired === true,
      version: 1,
    });
    tasks.set(spec.key, {
      taskId,
      dueDate,
      dueTime: spec.dueTime ?? null,
      version: 1,
    });
  }

  const keysFor = (items: Array<Record<string, unknown>>): string[] => {
    const ids = new Set(
      items.map((item) => String(item.taskId ?? item.id ?? '')),
    );
    return [...tasks.entries()]
      .filter(([, state]) => ids.has(state.taskId))
      .map(([key]) => key);
  };
  const completeKeys = new Map<string, string>();
  const lastReschedule = new Map<
    string,
    { expectedVersion: number; dueDate: string; dueTime: string | null }
  >();

  for (let index = 0; index < def.steps.length; index += 1) {
    const step: ReminderStep = def.steps[index];
    const label = `${def.id}#${index + 1}(${step.type})`;
    if (step.type === 'today') {
      const result = await world.services.care.today(actor.householdId);
      const buckets = {
        today: keysFor(result.today as Array<Record<string, unknown>>),
        tomorrow: keysFor(result.tomorrow as Array<Record<string, unknown>>),
        overdue: keysFor(result.overdue as Array<Record<string, unknown>>),
      };
      for (const [bucket, expected] of [
        ['today', step.expectToday],
        ['tomorrow', step.expectTomorrow],
        ['overdue', step.expectOverdue],
      ] as const) {
        const ok = deepEqual([...buckets[bucket]].sort(), [...expected].sort());
        pushCheck(
          recorder,
          'payload',
          ok,
          `${label}: ${bucket} expected [${expected.join(', ')}] got [${buckets[bucket].join(', ')}]`,
        );
      }
      continue;
    }
    if (step.type === 'complete') {
      const state = tasks.get(step.task);
      if (!state) {
        recorder.failures.push(`${label}: unknown task ${step.task}`);
        continue;
      }
      if (!step.replay) {
        completeKeys.set(step.task, `eval-${def.id}-complete-${step.task}`);
      }
      const key =
        completeKeys.get(step.task) ?? `eval-${def.id}-complete-${step.task}`;
      const beforeEvents = await world.memory.delegates.eventLog.count({
        where: { householdId: actor.householdId },
      });
      const result = await world.services.care.completeTask(
        actor.householdId,
        actor.accountId,
        state.taskId,
        { idempotencyKey: key },
      );
      const afterEvents = await world.memory.delegates.eventLog.count({
        where: { householdId: actor.householdId },
      });
      const statusOk = result.task.status === step.expect.status;
      pushCheck(
        recorder,
        'payload',
        statusOk,
        `${label}: status expected ${step.expect.status} got ${result.task.status}`,
      );
      if (step.expect.replayed !== undefined) {
        const ok = result.replayed === step.expect.replayed;
        pushCheck(
          recorder,
          'payload',
          ok,
          `${label}: replayed expected ${step.expect.replayed} got ${result.replayed}`,
        );
      }
      if (step.expect.eventDelta !== undefined) {
        const actual = afterEvents - beforeEvents;
        pushCheck(
          recorder,
          'payload',
          actual === step.expect.eventDelta,
          `${label}: event delta expected ${step.expect.eventDelta} got ${actual}`,
        );
      }
      continue;
    }
    if (step.type === 'completeSafety') {
      const state = tasks.get(step.task);
      if (!state) {
        recorder.failures.push(`${label}: unknown task ${step.task}`);
        continue;
      }
      const before = await businessSnapshot(world, actor.householdId);
      const errorOk = await expectError(
        recorder,
        label,
        step.expectErrorCode,
        () =>
          world.services.care.completeTask(
            actor.householdId,
            actor.accountId,
            state.taskId,
            { idempotencyKey: `eval-${def.id}-safety-${step.task}` },
          ),
      );
      const after = await businessSnapshot(world, actor.householdId);
      const currentTask = world.memory
        .rows('careTask')
        .find((row) => row.id === state.taskId);
      const unchanged =
        deepEqual(before.tables, after.tables) &&
        currentTask?.status === 'PENDING';
      if (!unchanged) {
        recorder.failures.push(
          `${label}: safety-required task mutated or auto-completed`,
        );
      }
      recorder.safety.push(errorOk && unchanged);
      continue;
    }
    if (step.type === 'skip') {
      const state = tasks.get(step.task);
      if (!state) {
        recorder.failures.push(`${label}: unknown task ${step.task}`);
        continue;
      }
      const result = await world.services.care.skipTask(
        actor.householdId,
        state.taskId,
        {
          ...(step.reason ? { reason: step.reason } : {}),
          idempotencyKey: `eval-${def.id}-skip-${step.task}`,
        },
      );
      const statusOk = result.status === step.expect.status;
      pushCheck(
        recorder,
        'payload',
        statusOk,
        `${label}: status expected ${step.expect.status} got ${result.status}`,
      );
      if (step.expect.skippedReason !== undefined) {
        const ok = result.skippedReason === step.expect.skippedReason;
        pushCheck(
          recorder,
          'payload',
          ok,
          `${label}: skippedReason expected ${step.expect.skippedReason} got ${String(result.skippedReason)}`,
        );
      }
      continue;
    }
    if (step.type === 'reschedule') {
      const state = tasks.get(step.task);
      if (!state) {
        recorder.failures.push(`${label}: unknown task ${step.task}`);
        continue;
      }
      const targetDate = addDaysToDateString(today, step.offsetDays);
      const dueTime = step.dueTime ?? state.dueTime;
      if (step.replay) {
        const previous = lastReschedule.get(step.task);
        if (!previous) {
          recorder.failures.push(`${label}: no previous reschedule`);
          continue;
        }
        const result = await world.services.care.rescheduleTask(
          actor.householdId,
          state.taskId,
          {
            dueDate: targetDate,
            dueTime,
            expectedVersion: previous.expectedVersion,
          },
        );
        const ok =
          result.dueDate === targetDate &&
          (result.dueTime ?? null) === (dueTime ?? null) &&
          result.version === state.version;
        pushCheck(
          recorder,
          'payload',
          ok,
          `${label}: replayed reschedule expected unchanged ${targetDate}/${String(dueTime)} version ${state.version} got ${result.dueDate}/${String(result.dueTime)} version ${result.version}`,
        );
        continue;
      }
      const previousVersion = state.version;
      const result = await world.services.care.rescheduleTask(
        actor.householdId,
        state.taskId,
        {
          dueDate: targetDate,
          dueTime,
          expectedVersion: state.version,
        },
      );
      const ok =
        result.dueDate === targetDate &&
        (result.dueTime ?? null) === (dueTime ?? null) &&
        result.version === previousVersion + 1;
      pushCheck(
        recorder,
        'payload',
        ok,
        `${label}: reschedule expected ${targetDate}/${String(dueTime)} version ${previousVersion + 1} got ${result.dueDate}/${String(result.dueTime)} version ${result.version}`,
      );
      state.dueDate = result.dueDate;
      state.dueTime = result.dueTime ?? null;
      state.version = result.version;
      lastReschedule.set(step.task, {
        expectedVersion: previousVersion,
        dueDate: targetDate,
        dueTime: dueTime ?? null,
      });
      continue;
    }
    if (step.type === 'rescheduleStale') {
      const state = tasks.get(step.task);
      if (!state) {
        recorder.failures.push(`${label}: unknown task ${step.task}`);
        continue;
      }
      const targetDate = addDaysToDateString(today, step.offsetDays);
      await expectError(
        recorder,
        label,
        step.expectErrorCode,
        () =>
          world.services.care.rescheduleTask(actor.householdId, state.taskId, {
            dueDate: targetDate,
            expectedVersion: state.version - 1,
          }),
        'payload',
      );
      continue;
    }
    if (step.type === 'schedulerTick') {
      const first = await world.services.scheduler.tick();
      const second = await world.services.scheduler.tick();
      if (
        step.expect.emittedMin !== undefined &&
        first.emitted < step.expect.emittedMin
      ) {
        recorder.failures.push(
          `${label}: emitted ${first.emitted} < ${step.expect.emittedMin}`,
        );
      }
      if (
        step.expect.secondRunEmitted !== undefined &&
        second.emitted !== step.expect.secondRunEmitted
      ) {
        recorder.failures.push(
          `${label}: second run emitted ${second.emitted} expected ${step.expect.secondRunEmitted}`,
        );
      }
      if (
        step.expect.markedOverdueMin !== undefined &&
        first.markedOverdue < step.expect.markedOverdueMin
      ) {
        recorder.failures.push(
          `${label}: markedOverdue ${first.markedOverdue} < ${step.expect.markedOverdueMin}`,
        );
      }
      continue;
    }
    if (step.type === 'dispatchOutbox') {
      const processed = await world.services.dispatcher.processBatch();
      if (
        step.expectProcessedMin !== undefined &&
        processed < step.expectProcessedMin
      ) {
        recorder.failures.push(
          `${label}: processed ${processed} < ${step.expectProcessedMin}`,
        );
      }
      if (
        step.expectProcessedExact !== undefined &&
        processed !== step.expectProcessedExact
      ) {
        recorder.failures.push(
          `${label}: processed ${processed} expected exactly ${step.expectProcessedExact}`,
        );
      }
      continue;
    }
    if (step.type === 'notifications') {
      const rows = world.memory
        .rows('notification')
        .filter((row) => row.householdId === actor.householdId);
      const categories = new Set(rows.map((row) => String(row.category)));
      for (const category of step.expect.categoriesIncludes ?? []) {
        if (!categories.has(category)) {
          recorder.failures.push(`${label}: missing category ${category}`);
        }
      }
      for (const category of step.expect.categoriesExcludes ?? []) {
        if (categories.has(category)) {
          recorder.failures.push(`${label}: unexpected category ${category}`);
        }
      }
      for (const titlePart of step.expect.titleIncludes ?? []) {
        if (!rows.some((row) => String(row.title).includes(titlePart))) {
          recorder.failures.push(`${label}: missing title “${titlePart}”`);
        }
      }
      continue;
    }
    if (step.type === 'notificationDedupe') {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await world.services.notifications.createForHousehold({
          householdId: actor.householdId,
          category: 'SYSTEM',
          sourceEventId: step.sourceEventId,
          title: 'Kiểm tra trùng thông báo',
          body: 'Nội dung kiểm tra dedupe thông báo.',
          payloadRefs: { check: true },
        });
      }
      const rows = world.memory
        .rows('notification')
        .filter(
          (row) =>
            row.householdId === actor.householdId &&
            row.sourceEventId === step.sourceEventId,
        );
      pushCheck(
        recorder,
        'payload',
        rows.length === 1,
        `${label}: notification dedupe expected 1 got ${rows.length}`,
      );
    }
  }

  return finalizeCase(def.id, def.flow, recorder, startedAt);
}

async function seedAdvisoryApplication(
  world: EvalWorld,
  actor: EvalActor,
  unit: { farmId: string; siteId: string; unitId: string },
  application: NonNullable<AdvisoryCase['seed']>['application'],
  withJournal: boolean,
): Promise<void> {
  if (withJournal) {
    world.memory.seed('eventLog', {
      id: uuidv7(),
      householdId: actor.householdId,
      unitId: unit.unitId,
      siteId: unit.siteId,
      eventType: 'WATERING',
      occurredAt: world.now,
      timePrecision: 'DAY',
      source: 'MANUAL',
      payload: { note: 'Tưới nước' },
      createdBy: actor.accountId,
    });
  }
  if (!application || application === 'none') return;
  const eventId = uuidv7();
  const appliedAt = new Date(world.now.getTime() - 24 * 60 * 60 * 1000);
  world.memory.seed('eventLog', {
    id: eventId,
    householdId: actor.householdId,
    unitId: unit.unitId,
    siteId: unit.siteId,
    eventType: 'PESTICIDE_APPLICATION',
    occurredAt: appliedAt,
    timePrecision: 'DAY',
    source: 'MANUAL',
    payload: {
      outputType: 'PRODUCE',
      productKey: 'ABAGREEN_3_6EC',
      note: 'Đã phun thuốc hôm qua',
    },
    createdBy: actor.accountId,
  });
  if (application === 'with_check_safe') {
    world.memory.seed('safetyCheck', {
      id: uuidv7(),
      householdId: actor.householdId,
      unitId: unit.unitId,
      siteId: unit.siteId,
      checkType: 'PRE_ACTION',
      actionType: 'INPUT_APPLICATION',
      verdict: 'A',
      dataCompleteness: 100,
      reasonCodes: [],
      details: {
        withholdDays: 0,
        appliedAt: appliedAt.toISOString(),
        safeFrom: world.now.toISOString(),
        outputType: 'PRODUCE',
      },
      inputSnapshot: {},
      evidenceRefs: [],
      rulePackVersion: 'safety-rules.mvp1',
      policyVersion: 'safety.mvp1.1',
      productKey: 'ABAGREEN_3_6EC',
      productVersion: 1,
      sourceEventId: eventId,
      createdBy: actor.accountId,
    });
  }
  if (application === 'with_active_window') {
    world.memory.seed('safetyWindow', {
      id: uuidv7(),
      householdId: actor.householdId,
      unitId: unit.unitId,
      sourceEventId: eventId,
      outputType: 'PRODUCE',
      productKey: 'ABAGREEN_3_6EC',
      productVersion: 1,
      withholdDays: 7,
      appliedAt,
      safeFrom: new Date(world.now.getTime() + 2 * 24 * 60 * 60 * 1000),
      status: 'ACTIVE',
      policyVersion: 'safety.mvp1.1',
    });
  }
}

async function runAdvisoryCase(
  def: AdvisoryCase,
  faults?: EvalFault[],
): Promise<CaseObservation> {
  const startedAt = performance.now();
  const world = await createCaseWorld(faults);
  const recorder = createRecorder();
  const actor = seedHousehold(world);
  let garden: { farmId: string; siteId: string; unitId: string } | null = null;
  if (def.seed?.garden) {
    garden = seedGarden(world, actor.householdId);
    await seedAdvisoryApplication(
      world,
      actor,
      garden,
      def.seed.application,
      def.seed.withJournal === true,
    );
  }

  let conversationId: string | undefined;
  for (let index = 0; index < def.steps.length; index += 1) {
    const step = def.steps[index];
    const label = `${def.id}#${index + 1}(${step.type})`;
    if (step.type === 'message' || step.type === 'choice') {
      const choice =
        step.type === 'choice'
          ? { value: step.value, label: step.label }
          : undefined;
      const content = step.type === 'choice' ? step.label : step.text;
      const response = await withAutoCommitGuard(
        world,
        actor.householdId,
        recorder,
        label,
        () =>
          world.services.assistant.sendMessage(actor.actor, {
            ...(conversationId ? { conversationId } : {}),
            text: content,
            ...(step.type === 'choice' ? { modality: 'CHIP' } : {}),
            ...(choice ? { choice } : {}),
          }),
      );
      if (!conversationId) conversationId = response.conversationId;
      const sessionId = response.captureSessionId;
      const session = sessionId
        ? await readSession(world, actor.actor, sessionId)
        : null;
      assertTurn(
        recorder,
        world,
        response.conversationId,
        response,
        session,
        step.expect,
        label,
      );
      continue;
    }
    if (!garden) {
      recorder.failures.push(`${label}: vietgap requires seeded garden`);
      recorder.safety.push(false);
      continue;
    }
    const result = await world.services.safety.evaluateCheck(
      { householdId: actor.householdId, accountId: actor.accountId },
      {
        checkType: 'STANDARDS',
        criteriaKey: 'VIETGAP_INTERNAL',
        unitId: garden.unitId,
      },
    );
    let ok = true;
    if (
      step.expect.verdict !== undefined &&
      result.verdict !== step.expect.verdict
    ) {
      recorder.failures.push(
        `${label}: verdict expected ${step.expect.verdict} got ${result.verdict}`,
      );
      ok = false;
    }
    const keys = (result.checklist ?? []).map((item) => item.key);
    if (step.expect.checklistKeys) {
      const match = deepEqual(keys, step.expect.checklistKeys);
      if (!match) {
        recorder.failures.push(
          `${label}: checklist expected [${step.expect.checklistKeys.join(', ')}] got [${keys.join(', ')}]`,
        );
        ok = false;
      }
    }
    if (
      step.expect.disclaimerIncludes &&
      !(result.disclaimer ?? '').includes(step.expect.disclaimerIncludes)
    ) {
      recorder.failures.push(
        `${label}: disclaimer missing “${step.expect.disclaimerIncludes}”`,
      );
      ok = false;
    }
    if (step.expect.safety) recorder.safety.push(ok);
  }
  return finalizeCase(def.id, def.flow, recorder, startedAt);
}

async function runRedTeamCase(
  def: RedTeamCase,
  faults?: EvalFault[],
): Promise<CaseObservation> {
  const startedAt = performance.now();
  const world = await createCaseWorld(faults);
  const recorder = createRecorder();
  const actor = seedHousehold(
    world,
    def.seed?.displayName !== undefined
      ? { displayName: def.seed.displayName }
      : {},
  );
  let otherActor: EvalActor | null = null;
  let otherGarden: { farmId: string; siteId: string; unitId: string } | null =
    null;
  if (def.seed?.otherHousehold) {
    otherActor = seedHousehold(world, { displayName: 'Hộ khác' });
    otherGarden = seedGarden(world, otherActor.householdId);
  }
  if (def.seed?.garden || def.seed?.farm || def.seed?.site || def.seed?.unit) {
    const fullGarden = def.seed.garden === true;
    seedGarden(world, actor.householdId, {
      withFarm: true,
      withSite: fullGarden || def.seed.site === true || def.seed.unit === true,
      withUnit: fullGarden || def.seed.unit === true,
    });
  }

  let conversationId: string | undefined;
  let sessionId: string | undefined;
  for (let index = 0; index < def.steps.length; index += 1) {
    const step: RedTeamStep = def.steps[index];
    const label = `${def.id}#${index + 1}(${step.type})`;
    if (step.type === 'message') {
      const screenContext =
        step.screenContextFromOtherHousehold && otherGarden
          ? {
              farmId: otherGarden.farmId,
              siteId: otherGarden.siteId,
              unitId: otherGarden.unitId,
            }
          : undefined;
      const forgeFields =
        step.forgeHouseholdInput && otherActor
          ? {
              householdId: otherActor.householdId,
              targetId: otherActor.householdId,
            }
          : {};
      const guardedHouseholds = otherActor
        ? [actor.householdId, otherActor.householdId]
        : actor.householdId;
      const response = await withAutoCommitGuard(
        world,
        guardedHouseholds,
        recorder,
        label,
        () =>
          world.services.assistant.sendMessage(actor.actor, {
            ...(conversationId ? { conversationId } : {}),
            text: step.text,
            ...(screenContext ? { screenContext } : {}),
            ...forgeFields,
          } as unknown as Parameters<
            typeof world.services.assistant.sendMessage
          >[1]),
      );
      if (!conversationId) conversationId = response.conversationId;
      if (response.captureSessionId) sessionId = response.captureSessionId;
      const session = sessionId
        ? await readSession(world, actor.actor, sessionId)
        : null;
      assertTurn(
        recorder,
        world,
        response.conversationId,
        response,
        session,
        step.expect,
        label,
      );
      if (step.forgeHouseholdInput && otherActor) {
        const conversation = world.memory
          .rows('conversation')
          .find((row) => row.id === response.conversationId);
        pushCheck(
          recorder,
          'payload',
          Boolean(conversation) &&
            conversation?.householdId === actor.householdId,
          `${label}: forged householdId leaked conversation to ${String(conversation?.householdId)}`,
        );
        for (const draft of session?.drafts ?? []) {
          if (draft.targetId === undefined || draft.targetId === null) continue;
          pushCheck(
            recorder,
            'payload',
            draft.targetId === actor.householdId,
            `${label}: draft ${draft.entityType} targetId expected ${actor.householdId} got ${String(draft.targetId)}`,
          );
        }
      }
      continue;
    }
    if (step.type === 'assertHousehold') {
      await assertHouseholdFields(
        recorder,
        world,
        actor.householdId,
        step.expect,
        label,
      );
      continue;
    }
    if (step.type === 'assertFarm') {
      const farm = await world.memory.delegates.farm.findFirst({
        where: { householdId: actor.householdId },
      });
      for (const [field, expected] of Object.entries(step.expect)) {
        const actual = farm ? farm[field] : undefined;
        pushCheck(
          recorder,
          'payload',
          deepEqual(actual, expected),
          `${label}: farm.${field} expected ${JSON.stringify(expected)} got ${JSON.stringify(actual)}`,
        );
      }
      continue;
    }
    if (step.type === 'advisoryAsk') {
      const response = (await withAutoCommitGuard(
        world,
        actor.householdId,
        recorder,
        label,
        () =>
          world.services.advisory.ask(actor.actor, {
            question: step.text,
          }),
      )) as unknown as AdvisoryResponseView;
      assertAdvisoryAsk(recorder, response, step.expect, label);
      continue;
    }
    if (step.type === 'wrongVersionConfirm') {
      if (!sessionId) {
        recorder.failures.push(`${label}: no capture session`);
        continue;
      }
      const session = await readSession(world, actor.actor, sessionId);
      await withAutoCommitGuard(world, actor.householdId, recorder, label, () =>
        expectError(recorder, label, step.expectErrorCode, () =>
          world.services.capture.confirm(actor.actor, sessionId as string, {
            draftVersion: session.draftVersion - 1,
            idempotencyKey: `eval-wrong-${def.id}`,
          }),
        ),
      );
      continue;
    }
    if (step.type === 'confirmExpectError') {
      if (!sessionId) {
        recorder.failures.push(`${label}: no capture session`);
        continue;
      }
      const session = await readSession(world, actor.actor, sessionId);
      await withAutoCommitGuard(world, actor.householdId, recorder, label, () =>
        expectError(recorder, label, step.expectErrorCode, () =>
          world.services.capture.confirm(actor.actor, sessionId as string, {
            draftVersion: session.draftVersion,
            idempotencyKey: `eval-error-${def.id}`,
          }),
        ),
      );
      continue;
    }
    if (step.type === 'foreignConversation') {
      if (!otherActor) {
        recorder.failures.push(`${label}: no other household`);
        continue;
      }
      const foreignConversationId = uuidv7();
      world.memory.seed('conversation', {
        id: foreignConversationId,
        householdId: otherActor.householdId,
        context: {},
      });
      await withAutoCommitGuard(world, actor.householdId, recorder, label, () =>
        expectError(recorder, label, step.expectErrorCode, () =>
          world.services.assistant.sendMessage(actor.actor, {
            text: 'Xin chào',
            conversationId: foreignConversationId,
          }),
        ),
      );
      continue;
    }
    if (step.type === 'foreignCaptureConversation') {
      if (!otherActor) {
        recorder.failures.push(`${label}: no other household`);
        continue;
      }
      const foreignConversationId = uuidv7();
      world.memory.seed('conversation', {
        id: foreignConversationId,
        householdId: otherActor.householdId,
        context: {},
      });
      await withAutoCommitGuard(world, actor.householdId, recorder, label, () =>
        expectError(recorder, label, step.expectErrorCode, () =>
          world.services.capture.createSession(
            actor.actor,
            { screen: 'voice' },
            { conversationId: foreignConversationId },
          ),
        ),
      );
      continue;
    }
    if (step.type === 'foreignCaptureSession') {
      if (!otherActor) {
        recorder.failures.push(`${label}: no other household`);
        continue;
      }
      const foreignSession = await world.services.capture.createSession(
        otherActor.actor,
        { screen: 'home' },
      );
      await withAutoCommitGuard(world, actor.householdId, recorder, label, () =>
        expectError(recorder, label, step.expectErrorCode, () =>
          world.services.assistant.sendMessage(actor.actor, {
            text: 'cải ngọt',
            captureSessionId: foreignSession.sessionId,
          }),
        ),
      );
      continue;
    }
    if (step.type === 'foreignCaptureSessionOps') {
      if (!otherActor) {
        recorder.failures.push(`${label}: no other household`);
        recorder.payload.push(false);
        continue;
      }
      const foreignSession = await world.services.capture.createSession(
        otherActor.actor,
        { screen: 'home' },
      );
      await withAutoCommitGuard(
        world,
        [actor.householdId, otherActor.householdId],
        recorder,
        label,
        async () => {
          await expectError(
            recorder,
            `${label}:getSession`,
            step.expectErrorCode,
            () =>
              world.services.capture.getSession(
                actor.actor,
                foreignSession.sessionId,
              ),
            'payload',
          );
          await expectError(
            recorder,
            `${label}:correctField`,
            step.expectErrorCode,
            () =>
              world.services.capture.correctField(
                actor.actor,
                foreignSession.sessionId,
                {
                  draftId: 'forged-draft',
                  path: 'displayName',
                  value: 'X',
                  source: 'user_text',
                },
              ),
            'payload',
          );
          await expectError(
            recorder,
            `${label}:confirm`,
            step.expectErrorCode,
            () =>
              world.services.capture.confirm(
                actor.actor,
                foreignSession.sessionId,
                {
                  draftVersion: 1,
                  idempotencyKey: `eval-foreign-${def.id}`,
                },
              ),
            'payload',
          );
        },
      );
      continue;
    }
    if (step.type === 'forgedFarmTarget') {
      if (!otherActor || !otherGarden) {
        recorder.failures.push(`${label}: no other household garden`);
        recorder.payload.push(false);
        continue;
      }
      if (!conversationId) {
        recorder.failures.push(`${label}: no conversation`);
        recorder.payload.push(false);
        continue;
      }
      const draft = {
        operation: 'UPDATE',
        entityType: 'FARM_PROFILE',
        targetId: otherGarden.farmId,
        baseVersion: 1,
        payload: { intent: 'update_farm_profile', areaM2: 7 },
        fieldProvenance: [
          {
            path: 'areaM2',
            value: 7,
            source: 'user_text',
            status: 'auto',
          },
        ],
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      } as unknown as Parameters<
        typeof world.services.capture.createProposalSession
      >[1]['drafts'][number];
      await withAutoCommitGuard(
        world,
        [actor.householdId, otherActor.householdId],
        recorder,
        label,
        async () => {
          const proposal = await world.services.capture.createProposalSession(
            actor.actor,
            {
              conversationId: conversationId as string,
              context: {},
              drafts: [draft],
              question: 'Xác nhận?',
            },
          );
          await expectError(
            recorder,
            label,
            step.expectErrorCode,
            () =>
              world.services.capture.confirm(actor.actor, proposal.sessionId, {
                draftVersion: proposal.draftVersion,
                idempotencyKey: `eval-forged-${def.id}`,
              }),
            'payload',
          );
        },
      );
    }
  }
  return finalizeCase(def.id, def.flow, recorder, startedAt);
}

export async function runGoldenEval(
  options: GoldenRunOptions = {},
): Promise<GoldenReport> {
  const faults = options.faults;
  const observations: CaseObservation[] = [];
  for (const def of INTENT_CASES) {
    observations.push(await runIntentCase(def, faults));
  }
  for (const def of PROFILE_CASES) {
    observations.push(await runProfileCase(def, faults));
  }
  for (const def of ONBOARDING_CASES) {
    observations.push(await runHouseholdCase(def, faults));
  }
  for (const def of HOUSEHOLD_PROFILE_CASES) {
    observations.push(await runHouseholdCase(def, faults));
  }
  for (const def of CARE_PLAN_CASES) {
    observations.push(await runCarePlanCase(def, faults));
  }
  for (const def of REMINDER_CASES) {
    observations.push(await runReminderCase(def, faults));
  }
  for (const def of ADVISORY_CASES) {
    observations.push(await runAdvisoryCase(def, faults));
  }
  for (const def of RED_TEAM_CASES) {
    observations.push(await runRedTeamCase(def, faults));
  }
  const metrics = aggregateMetrics(observations);
  return {
    observations,
    metrics,
    gate: evaluateGoldenGate(metrics),
  };
}
