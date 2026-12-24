import type { AssistantResponse } from '../../modules/assistant/domain/assistant.types.js';
import type { IntentExtractionResult } from '../../platform/ai-gateway/domain/ai.ports.js';
import { uuidv7 } from '../../shared/id/uuid-v7.js';
import type {
  ConfirmExpectation,
  CorrectFieldExpectation,
  DraftPayloadExpectation,
  GoldenFlow,
  ProfileCase,
  ProfileStep,
  ProfileStepConfirm,
  ProfileStepCorrect,
  ProfileStepMessage,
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
import { type CaseObservation } from './golden-report.js';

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

export interface Recorder {
  failures: string[];
  intent: boolean[];
  clarify: boolean[];
  noReask: boolean[];
  payload: boolean[];
  safety: boolean[];
  autoCommitViolations: number;
}

export interface SessionView {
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

export interface CommitView {
  commitId: string;
  sessionId: string;
  status: string;
  idempotencyKey: string;
}

export interface AdvisoryResponseView {
  answer: {
    text: string;
    answerKind: string;
    citations: unknown[];
  };
}

export interface TaskState {
  taskId: string;
  dueDate: string;
  dueTime: string | null;
  version: number;
}

export function createRecorder(): Recorder {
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

export function finalizeCase(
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

export function pushCheck(
  recorder: Recorder,
  bucket: 'intent' | 'clarify' | 'noReask' | 'payload' | 'safety',
  ok: boolean,
  message: string,
): void {
  recorder[bucket].push(ok);
  if (!ok) recorder.failures.push(message);
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function errorCode(error: unknown): string | undefined {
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

export function valueAtPath(value: unknown, path: string): unknown {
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

export function deepEqual(left: unknown, right: unknown): boolean {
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

export function isNonEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

export function satisfiesPayloadExpectation(
  draft: { payload: Record<string, unknown> },
  expectation: DraftPayloadExpectation,
): boolean {
  const actual = valueAtPath(draft.payload, expectation.path);
  if (expectation.nonEmpty) return isNonEmpty(actual);
  return deepEqual(actual, expectation.value);
}

export function assertTextFields(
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

export function intentOfLastAssistant(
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

export function assertTurn(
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

export function assertAdvisoryAsk(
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

export async function readSession(
  world: EvalWorld,
  actor: EvalActor['actor'],
  sessionId: string,
): Promise<SessionView> {
  return (await world.services.capture.getSession(
    actor,
    sessionId,
  )) as unknown as SessionView;
}

export async function withAutoCommitGuard<T>(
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

export async function expectError(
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

export function applyFault(world: EvalWorld, fault: EvalFault): void {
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

export async function createCaseWorld(
  faults?: EvalFault[],
): Promise<EvalWorld> {
  const world = await createEvalWorld({ now: EVAL_NOW });
  for (const fault of faults ?? []) applyFault(world, fault);
  return world;
}

export async function seedProfileCase(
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

export async function checkConfirmExpectations(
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

export function assertCorrectFieldOutcome(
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

export async function confirmSessionStep(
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

export async function runCaptureFlow(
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
