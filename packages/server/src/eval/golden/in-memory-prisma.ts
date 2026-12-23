import type { PrismaService } from '../../shared/database/prisma.service.js';
import { uuidv7 } from '../../shared/id/uuid-v7.js';

type Row = Record<string, unknown>;

type Relation =
  | { kind: 'belongsTo'; table: string; fk: string }
  | { kind: 'hasMany'; table: string; fk: string };

type GetRows = (table: string) => Row[];

const RELATIONS: Record<string, Record<string, Relation>> = {
  captureSession: {
    turns: { kind: 'hasMany', table: 'captureTurn', fk: 'sessionId' },
    drafts: { kind: 'hasMany', table: 'entityDraft', fk: 'sessionId' },
    commits: { kind: 'hasMany', table: 'captureCommit', fk: 'sessionId' },
  },
  captureTurn: {
    session: { kind: 'belongsTo', table: 'captureSession', fk: 'sessionId' },
  },
  entityDraft: {
    session: { kind: 'belongsTo', table: 'captureSession', fk: 'sessionId' },
  },
  captureCommit: {
    session: { kind: 'belongsTo', table: 'captureSession', fk: 'sessionId' },
  },
  conversation: {
    messages: {
      kind: 'hasMany',
      table: 'conversationMessage',
      fk: 'conversationId',
    },
  },
  conversationMessage: {
    conversation: {
      kind: 'belongsTo',
      table: 'conversation',
      fk: 'conversationId',
    },
  },
  household: {
    owner: { kind: 'belongsTo', table: 'account', fk: 'ownerAccountId' },
    consents: { kind: 'hasMany', table: 'consent', fk: 'householdId' },
  },
  account: {
    household: { kind: 'hasMany', table: 'household', fk: 'ownerAccountId' },
  },
  consent: {
    household: { kind: 'belongsTo', table: 'household', fk: 'householdId' },
  },
  farm: {
    household: { kind: 'belongsTo', table: 'household', fk: 'householdId' },
    sites: { kind: 'hasMany', table: 'site', fk: 'farmId' },
  },
  site: {
    farm: { kind: 'belongsTo', table: 'farm', fk: 'farmId' },
    units: { kind: 'hasMany', table: 'productionUnit', fk: 'siteId' },
    events: { kind: 'hasMany', table: 'eventLog', fk: 'siteId' },
  },
  productionUnit: {
    site: { kind: 'belongsTo', table: 'site', fk: 'siteId' },
    events: { kind: 'hasMany', table: 'eventLog', fk: 'unitId' },
  },
  eventLog: {
    unit: { kind: 'belongsTo', table: 'productionUnit', fk: 'unitId' },
    site: { kind: 'belongsTo', table: 'site', fk: 'siteId' },
  },
  product: {
    targetUses: {
      kind: 'hasMany',
      table: 'productTargetUse',
      fk: 'productId',
    },
  },
  productTargetUse: {
    product: { kind: 'belongsTo', table: 'product', fk: 'productId' },
  },
  carePlan: {
    tasks: { kind: 'hasMany', table: 'careTask', fk: 'planId' },
  },
  careTask: {
    plan: { kind: 'belongsTo', table: 'carePlan', fk: 'planId' },
  },
};

const COMPOUND_KEYS: Record<string, Record<string, string[]>> = {
  standardsCriteria: { key_version: ['key', 'version'] },
  notification: {
    householdId_sourceEventId_category: [
      'householdId',
      'sourceEventId',
      'category',
    ],
  },
  captureTurn: { sessionId_clientTurnId: ['sessionId', 'clientTurnId'] },
  answerFeedback: { answerId_householdId: ['answerId', 'householdId'] },
  weatherAlert: {
    source_externalAlertId_validFrom: [
      'source',
      'externalAlertId',
      'validFrom',
    ],
  },
  product: { productKey_version: ['productKey', 'version'] },
};

const OPERATOR_KEYS: Record<string, true> = {
  in: true,
  notIn: true,
  equals: true,
  not: true,
  gte: true,
  gt: true,
  lte: true,
  lt: true,
  contains: true,
  startsWith: true,
  endsWith: true,
  array_contains: true,
};

const TABLE_NAMES = [
  'account',
  'household',
  'consent',
  'farm',
  'site',
  'productionUnit',
  'eventLog',
  'weatherSnapshot',
  'weatherAlert',
  'conversation',
  'conversationMessage',
  'aiAnswerLog',
  'answerFeedback',
  'captureSession',
  'captureTurn',
  'entityDraft',
  'captureCommit',
  'notification',
  'careTemplate',
  'carePlan',
  'careTask',
  'knowledgeItem',
  'pestDiseaseProfile',
  'diagnosisCase',
  'referenceEntry',
  'unansweredQuestion',
  'product',
  'productTargetUse',
  'standardsCriteria',
  'safetyCheck',
  'safetyWindow',
  'outboxEvent',
] as const;

export interface MemoryDelegate {
  findUnique(args?: Record<string, unknown>): Promise<Row | null>;
  findUniqueOrThrow(args?: Record<string, unknown>): Promise<Row>;
  findFirst(args?: Record<string, unknown>): Promise<Row | null>;
  findMany(args?: Record<string, unknown>): Promise<Row[]>;
  count(args?: Record<string, unknown>): Promise<number>;
  create(args?: Record<string, unknown>): Promise<Row>;
  createMany(args?: Record<string, unknown>): Promise<{ count: number }>;
  update(args?: Record<string, unknown>): Promise<Row>;
  updateMany(args?: Record<string, unknown>): Promise<{ count: number }>;
  deleteMany(args?: Record<string, unknown>): Promise<{ count: number }>;
  upsert(args?: Record<string, unknown>): Promise<Row>;
}

export type MemoryTable =
  | 'account'
  | 'household'
  | 'consent'
  | 'farm'
  | 'site'
  | 'productionUnit'
  | 'eventLog'
  | 'weatherSnapshot'
  | 'weatherAlert'
  | 'conversation'
  | 'conversationMessage'
  | 'aiAnswerLog'
  | 'answerFeedback'
  | 'captureSession'
  | 'captureTurn'
  | 'entityDraft'
  | 'captureCommit'
  | 'notification'
  | 'careTemplate'
  | 'carePlan'
  | 'careTask'
  | 'knowledgeItem'
  | 'pestDiseaseProfile'
  | 'diagnosisCase'
  | 'referenceEntry'
  | 'unansweredQuestion'
  | 'product'
  | 'productTargetUse'
  | 'standardsCriteria'
  | 'safetyCheck'
  | 'safetyWindow'
  | 'outboxEvent';

export type MemoryDelegates = Record<MemoryTable, MemoryDelegate>;

export interface MemoryPrisma {
  prisma: PrismaService;
  delegates: MemoryDelegates;
  seed: (table: string, rows: Row | Row[]) => void;
  rows: (table: string) => Row[];
}

/**
 * Small in-memory Prisma-compatible store used by the golden evaluation
 * harness. It supports the query/transaction surface exercised by the real
 * server services so evaluation runs deterministically without PostgreSQL or
 * network access.
 */
export function createMemoryPrisma(): MemoryPrisma {
  const tables = new Map<string, Row[]>();
  for (const name of TABLE_NAMES) tables.set(name, []);
  let outboxSeq = 0;

  const tableRows = (table: string): Row[] => {
    let rows = tables.get(table);
    if (!rows) {
      rows = [];
      tables.set(table, rows);
    }
    return rows;
  };

  const findUniqueRow = (table: string, where: Row): Row | undefined => {
    return tableRows(table).find((row) =>
      matchWhere(tableRows, table, row, where),
    );
  };

  const delegateFor = (table: string) => {
    const delegate = {
      findUnique: async (args: Record<string, unknown> = {}) => {
        const row = findUniqueRow(table, (args.where as Row) ?? {});
        return row ? project(tableRows, table, row, args) : null;
      },
      findUniqueOrThrow: async (args: Record<string, unknown> = {}) => {
        const row = findUniqueRow(table, (args.where as Row) ?? {});
        if (!row) throw prismaNotFound(table, args.where);
        return project(tableRows, table, row, args);
      },
      findFirst: async (args: Record<string, unknown> = {}) => {
        const list = filterRows(table, args);
        return list[0] ? project(tableRows, table, list[0], args) : null;
      },
      findMany: async (args: Record<string, unknown> = {}) => {
        const list = filterRows(table, args);
        return applyDistinct(list, args).map((row) =>
          project(tableRows, table, row, args),
        );
      },
      count: async (args: Record<string, unknown> = {}) => {
        return filterRows(table, args).length;
      },
      create: async (args: Record<string, unknown> = {}) => {
        const row = createRow(table, (args.data as Row) ?? {});
        return project(tableRows, table, row, args);
      },
      createMany: async (args: Record<string, unknown> = {}) => {
        const items = (args.data as Row[]) ?? [];
        for (const item of items) createRow(table, item);
        return { count: items.length };
      },
      update: async (args: Record<string, unknown> = {}) => {
        const where = (args.where as Row) ?? {};
        const row = findUniqueRow(table, where);
        if (!row) throw prismaNotFound(table, where);
        const updated = applyData(table, row, (args.data as Row) ?? {});
        assertUnique(table, updated, row);
        replaceRow(table, row, updated);
        return project(tableRows, table, updated, args);
      },
      updateMany: async (args: Record<string, unknown> = {}) => {
        const rows = filterRows(table, args);
        const data = (args.data as Row) ?? {};
        for (const row of rows) {
          const updated = applyData(table, row, data);
          replaceRow(table, row, updated);
        }
        return { count: rows.length };
      },
      deleteMany: async (args: Record<string, unknown> = {}) => {
        const rows = filterRows(table, args);
        const remove = new Set(rows);
        tables.set(
          table,
          tableRows(table).filter((row) => !remove.has(row)),
        );
        return { count: rows.length };
      },
      upsert: async (args: Record<string, unknown> = {}) => {
        const where = (args.where as Row) ?? {};
        const existing = findUniqueRow(table, where);
        if (existing) {
          const updated = applyData(
            table,
            existing,
            (args.update as Row) ?? {},
          );
          assertUnique(table, updated, existing);
          replaceRow(table, existing, updated);
          return project(tableRows, table, updated, args);
        }
        const row = createRow(table, (args.create as Row) ?? {});
        return project(tableRows, table, row, args);
      },
    };

    const filterRows = (tableName: string, args: Record<string, unknown>) => {
      const where = (args.where as Row | undefined) ?? {};
      let rows = tableRows(tableName).filter((row) =>
        matchWhere(tableRows, tableName, row, where),
      );
      rows = sortRows(rows, args.orderBy);
      if (typeof args.skip === 'number') rows = rows.slice(args.skip);
      if (typeof args.take === 'number') rows = rows.slice(0, args.take);
      return rows;
    };

    return delegate;
  };

  const createRow = (table: string, data: Row): Row => {
    const now = new Date();
    const row: Row = {
      id: typeof data.id === 'string' && data.id ? data.id : uuidv7(),
      ...defaultsFor(table, now, () => outboxSeq++),
      ...clone(data),
    };
    if (row.createdAt === undefined) row.createdAt = now;
    if (!('updatedAt' in data) && HAS_UPDATED_AT[table]) {
      row.updatedAt = now;
    }
    assertUnique(table, row);
    tableRows(table).push(row);
    return row;
  };

  const replaceRow = (table: string, current: Row, updated: Row) => {
    const rows = tableRows(table);
    const index = rows.indexOf(current);
    if (index >= 0) rows[index] = updated;
  };

  const applyData = (table: string, row: Row, data: Row): Row => {
    const next: Row = { ...row };
    for (const [key, raw] of Object.entries(data)) {
      if (raw === undefined) continue;
      if (
        raw !== null &&
        typeof raw === 'object' &&
        !(raw instanceof Date) &&
        !Array.isArray(raw)
      ) {
        const obj = raw as Record<string, unknown>;
        if (typeof obj.increment === 'number') {
          next[key] = Number(next[key] ?? 0) + obj.increment;
          continue;
        }
        if (typeof obj.decrement === 'number') {
          next[key] = Number(next[key] ?? 0) - obj.decrement;
          continue;
        }
        if ('set' in obj && Object.keys(obj).length === 1) {
          next[key] = clone(obj.set);
          continue;
        }
      }
      next[key] = clone(raw);
    }
    if (HAS_UPDATED_AT[table]) next.updatedAt = new Date();
    return next;
  };

  const assertUnique = (table: string, row: Row, ignore?: Row) => {
    const rows = tableRows(table).filter((other) => other !== ignore);
    if (row.id !== undefined && rows.some((other) => other.id === row.id)) {
      throw uniqueError(table, ['id']);
    }
    const single: Record<string, string[]> = {
      account: ['loginIdentifier'],
      household: ['ownerAccountId'],
      captureCommit: ['idempotencyKey'],
      careTemplate: ['code'],
      referenceEntry: ['code'],
    };
    for (const field of single[table] ?? []) {
      if (row[field] === null || row[field] === undefined) continue;
      if (rows.some((other) => other[field] === row[field])) {
        throw uniqueError(table, [field]);
      }
    }
    const composite: Record<string, string[][]> = {
      captureTurn: [['sessionId', 'clientTurnId']],
      conversationMessage: [['conversationId', 'clientMessageId']],
      careTask: [['idempotencyKey']],
      notification: [['householdId', 'sourceEventId', 'category']],
      answerFeedback: [['answerId', 'householdId']],
      product: [['productKey', 'version']],
      standardsCriteria: [['key', 'version']],
    };
    for (const fields of composite[table] ?? []) {
      if (
        fields.some((field) => row[field] === null || row[field] === undefined)
      ) {
        continue;
      }
      if (
        rows.some((other) =>
          fields.every((field) => other[field] === row[field]),
        )
      ) {
        throw uniqueError(table, fields);
      }
    }
  };

  const transaction = async (input: unknown) => {
    if (typeof input !== 'function') {
      if (Array.isArray(input)) return Promise.all(input);
      return [];
    }
    const snapshot = new Map<string, Row[]>();
    for (const [name, rows] of tables) snapshot.set(name, rows.slice());
    try {
      return await (input as (tx: unknown) => Promise<unknown>)(prisma);
    } catch (error) {
      for (const [name, rows] of snapshot) tables.set(name, rows);
      throw error;
    }
  };

  const prisma = {
    $connect: async () => undefined,
    $disconnect: async () => undefined,
    $transaction: transaction,
  } as unknown as Record<string, unknown>;

  const delegates = {} as MemoryDelegates;
  for (const table of TABLE_NAMES) {
    const delegate = delegateFor(table) as unknown as MemoryDelegate;
    delegates[table] = delegate;
    prisma[table] = delegate;
  }

  return {
    prisma: prisma as unknown as PrismaService,
    delegates,
    seed: (table, rows) => {
      const list = Array.isArray(rows) ? rows : [rows];
      const now = new Date();
      for (const row of list) {
        const stored: Row = {
          id: uuidv7(),
          ...defaultsFor(table, now, () => outboxSeq++),
          ...clone(row),
        };
        assertUnique(table, stored);
        tableRows(table).push(stored);
      }
    },
    rows: (table) => tableRows(table).map((row) => clone(row)),
  };
}

const HAS_UPDATED_AT: Record<string, true> = {
  account: true,
  household: true,
  farm: true,
  site: true,
  productionUnit: true,
  weatherAlert: true,
  conversation: true,
  captureSession: true,
  entityDraft: true,
  notification: true,
  careTemplate: true,
  carePlan: true,
  careTask: true,
  knowledgeItem: true,
  pestDiseaseProfile: true,
  referenceEntry: true,
  unansweredQuestion: true,
  product: true,
  productTargetUse: true,
  standardsCriteria: true,
};

function defaultsFor(table: string, now: Date, nextSeq: () => number): Row {
  switch (table) {
    case 'household':
      return {
        textScale: 'normal',
        voiceEnabled: true,
        notifyWeather: true,
        notifyDiagnosis: true,
        notifyCapture: true,
        reminderEnabled: true,
        quietHoursStart: null,
        quietHoursEnd: null,
        goals: [],
        sensitiveGroups: [],
        safetyProfile: null,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
    case 'account':
      return {
        role: 'USER',
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
    case 'farm':
      return {
        type: 'GARDEN',
        status: 'ACTIVE',
        isDefault: false,
        areaM2: null,
        purpose: null,
        soilType: null,
        soilNotes: null,
        baselineInputNote: null,
        expectedStartAt: null,
        waterSource: null,
        profileProvenance: [],
        profileVersion: 1,
        updatedBy: null,
        provinceCode: null,
        communeCode: null,
        createdAt: now,
        updatedAt: now,
      };
    case 'site':
      return {
        areaM2: null,
        areaPrecision: 'EXACT',
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
    case 'productionUnit':
      return {
        domain: 'CROP',
        speciesId: null,
        catalogStatus: 'UNVERIFIED',
        variety: null,
        purpose: null,
        plantingMethod: null,
        areaM2: null,
        plantCount: null,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
    case 'eventLog':
      return {
        unitId: null,
        siteId: null,
        timePrecision: 'DAY',
        source: 'VOICE_CAPTURE',
        payload: {},
        provenance: null,
        correctsEventId: null,
        createdAt: now,
      };
    case 'weatherSnapshot':
      return {
        latitude: null,
        longitude: null,
        hourly: [],
        daily: [],
        fetchedAt: now,
        createdAt: now,
      };
    case 'weatherAlert':
      return {
        provinceCodes: [],
        communeCodes: [],
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
    case 'conversation':
      return {
        context: {},
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
    case 'conversationMessage':
      return {
        clientMessageId: null,
        modality: 'TEXT',
        citations: [],
        metadata: null,
        answerLogId: null,
        createdAt: now,
      };
    case 'aiAnswerLog':
      return { citations: [], createdAt: now };
    case 'captureSession':
      return {
        conversationId: null,
        context: {},
        locale: 'vi-VN',
        timezone: 'Asia/Ho_Chi_Minh',
        state: 'COLLECTING',
        draftVersion: 0,
        schemaVersion: 1,
        providerVersions: null,
        discardReason: null,
        lastActivityAt: now,
        createdAt: now,
        updatedAt: now,
      };
    case 'captureTurn':
      return {
        clientTurnId: null,
        transcript: null,
        normalizedText: null,
        extractedSlots: null,
        assistantQuestion: null,
        createdAt: now,
      };
    case 'entityDraft':
      return {
        operation: 'CREATE',
        targetId: null,
        baseVersion: null,
        payload: {},
        fieldProvenance: [],
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
        createdAt: now,
        updatedAt: now,
      };
    case 'captureCommit':
      return {
        createdRefs: [],
        rulePackVersion: null,
        validatorVersion: 'capture-validator.mvp1',
        schemaVersion: 1,
        errorCode: null,
        createdAt: now,
        committedAt: now,
      };
    case 'notification':
      return {
        priority: 'NORMAL',
        payloadRefs: {},
        readAt: null,
        createdAt: now,
      };
    case 'careTemplate':
      return {
        status: 'DRAFT',
        version: 1,
        scope: {},
        stages: [],
        approvedBy: null,
        approvedAt: null,
        retiredAt: null,
        createdAt: now,
        updatedAt: now,
      };
    case 'carePlan':
      return {
        status: 'ACTIVE',
        contextSnapshot: {},
        confirmedAt: null,
        createdAt: now,
        updatedAt: now,
      };
    case 'careTask':
      return {
        instructions: null,
        dueTime: null,
        status: 'PENDING',
        safetyRequired: false,
        completedEventId: null,
        completedAt: null,
        skippedReason: null,
        idempotencyKey: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
    case 'knowledgeItem':
      return {
        content: {},
        scope: {},
        sources: [],
        status: 'DRAFT',
        version: 1,
        validFrom: null,
        validTo: null,
        supersedesId: null,
        approvedBy: null,
        approvedAt: null,
        createdAt: now,
        updatedAt: now,
      };
    case 'pestDiseaseProfile':
      return {
        knowledgeItemId: null,
        knowledgeVersion: null,
        speciesIds: [],
        scientificName: null,
        symptomTags: [],
        ipmSteps: [],
        sources: [],
        scope: {},
        status: 'DRAFT',
        version: 1,
        supersedesId: null,
        approvedBy: null,
        approvedAt: null,
        createdAt: now,
        updatedAt: now,
      };
    case 'referenceEntry':
      return {
        code: null,
        parentCode: null,
        aliases: [],
        isGeneric: false,
        status: 'ACTIVE',
        version: 1,
        metadata: null,
        createdAt: now,
        updatedAt: now,
      };
    case 'unansweredQuestion':
      return {
        context: {},
        frequency: 1,
        status: 'OPEN',
        assignedTo: null,
        createdAt: now,
        updatedAt: now,
      };
    case 'product':
      return {
        version: 1,
        productGroup: null,
        manufacturer: null,
        importer: null,
        sources: [],
        status: 'DRAFT',
        approvedBy: null,
        approvedAt: null,
        createdAt: now,
        updatedAt: now,
      };
    case 'productTargetUse':
      return {
        speciesId: null,
        targetPest: null,
        dosageGuidance: null,
        withholdDays: null,
        contraindicated: false,
        note: null,
        createdAt: now,
        updatedAt: now,
      };
    case 'standardsCriteria':
      return {
        version: 1,
        description: '',
        requires: [],
        sources: [],
        status: 'DRAFT',
        approvedBy: null,
        approvedAt: null,
        createdAt: now,
        updatedAt: now,
      };
    case 'safetyCheck':
      return {
        unitId: null,
        siteId: null,
        actionType: null,
        reasonCodes: [],
        details: {},
        inputSnapshot: {},
        evidenceRefs: [],
        productKey: null,
        productVersion: null,
        criteriaKey: null,
        criteriaVersion: null,
        sourceEventId: null,
        createdAt: now,
      };
    case 'safetyWindow':
      return {
        status: 'ACTIVE',
        supersedesId: null,
        createdAt: now,
      };
    case 'outboxEvent':
      return {
        version: 1,
        householdId: null,
        status: 'PENDING',
        attempts: 0,
        availableAt: now,
        lockedUntil: null,
        lastError: null,
        processedAt: null,
        createdAt: now,
        seq: nextSeq(),
      };
    default:
      return { createdAt: now };
  }
}

function clone<T>(value: T): T {
  if (value === undefined) return value;
  return structuredClone(value);
}

function getPath(value: unknown, path: unknown[]): unknown {
  let current: unknown = value;
  for (const part of path) {
    if (Array.isArray(current) && typeof part === 'number') {
      current = current[part];
    } else if (typeof current === 'object' && current !== null) {
      current = (current as Record<string, unknown>)[String(part)];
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

function compareValues(left: unknown, right: unknown): number {
  const a = left instanceof Date ? left.getTime() : left;
  const b = right instanceof Date ? right.getTime() : right;
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

function matchField(actual: unknown, condition: unknown): boolean {
  if (condition === undefined) return true;
  if (condition === null) return actual === null || actual === undefined;
  if (condition instanceof Date) {
    return deepEqual(actual, condition);
  }
  if (Array.isArray(condition)) {
    return deepEqual(actual, condition);
  }
  if (typeof condition === 'object') {
    const obj = condition as Record<string, unknown>;
    if (Array.isArray(obj.path)) {
      const value = getPath(actual, obj.path);
      if ('equals' in obj) return deepEqual(value, obj.equals);
      if ('not' in obj) return !deepEqual(value, obj.not);
      return value !== undefined;
    }
    if (Object.keys(OPERATOR_KEYS).some((key) => key in obj)) {
      for (const [op, value] of Object.entries(obj)) {
        if (!matchOperator(actual, op, value)) return false;
      }
      return true;
    }
    return deepEqual(actual, condition);
  }
  return actual === condition;
}

function matchOperator(actual: unknown, op: string, value: unknown): boolean {
  switch (op) {
    case 'equals':
      return deepEqual(actual, value);
    case 'in':
      return (
        Array.isArray(value) &&
        value.some((candidate) => matchField(actual, candidate))
      );
    case 'notIn':
      return (
        Array.isArray(value) &&
        !value.some((candidate) => matchField(actual, candidate))
      );
    case 'not':
      return !matchField(actual, value);
    case 'gte':
      return compareValues(actual, value) >= 0;
    case 'gt':
      return compareValues(actual, value) > 0;
    // SQL: an empty column is never before a date.
    case 'lte':
      return actual != null && compareValues(actual, value) <= 0;
    case 'lt':
      return actual != null && compareValues(actual, value) < 0;
    case 'contains':
      return typeof actual === 'string' && actual.includes(String(value));
    case 'startsWith':
      return typeof actual === 'string' && actual.startsWith(String(value));
    case 'endsWith':
      return typeof actual === 'string' && actual.endsWith(String(value));
    case 'array_contains':
      return (
        Array.isArray(actual) &&
        Array.isArray(value) &&
        value.every((item) => actual.some((entry) => deepEqual(entry, item)))
      );
    default:
      return false;
  }
}

function matchWhere(
  getRows: GetRows,
  table: string,
  row: Row,
  where: Row,
): boolean {
  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;
    if (key === 'AND') {
      const list = Array.isArray(value) ? value : [value];
      if (!list.every((item) => matchWhere(getRows, table, row, item as Row))) {
        return false;
      }
      continue;
    }
    if (key === 'OR') {
      const list = Array.isArray(value) ? value : [value];
      if (!list.some((item) => matchWhere(getRows, table, row, item as Row))) {
        return false;
      }
      continue;
    }
    if (key === 'NOT') {
      const list = Array.isArray(value) ? value : [value];
      if (list.some((item) => matchWhere(getRows, table, row, item as Row))) {
        return false;
      }
      continue;
    }
    const compound = COMPOUND_KEYS[table]?.[key];
    if (compound && typeof value === 'object' && value !== null) {
      const parts = value as Row;
      const matched = compound.every((field) =>
        matchField(row[field], parts[field]),
      );
      if (!matched) return false;
      continue;
    }
    const relation = RELATIONS[table]?.[key];
    if (relation) {
      if (!matchRelation(getRows, relation, row, value)) return false;
      continue;
    }
    if (!matchField(row[key], value)) return false;
  }
  return true;
}

function matchRelation(
  getRows: GetRows,
  relation: Relation,
  row: Row,
  condition: unknown,
): boolean {
  if (relation.kind === 'belongsTo') {
    const target = getRows(relation.table).find(
      (candidate) => candidate.id === row[relation.fk],
    );
    if (!condition || typeof condition !== 'object') return Boolean(target);
    if (!target) return false;
    return matchWhere(getRows, relation.table, target, condition as Row);
  }
  const children = getRows(relation.table).filter(
    (candidate) => candidate[relation.fk] === row.id,
  );
  if (!condition || typeof condition !== 'object') return children.length > 0;
  const obj = condition as Row;
  if ('some' in obj) {
    return children.some((child) =>
      matchWhere(getRows, relation.table, child, obj.some as Row),
    );
  }
  if ('every' in obj) {
    return children.every((child) =>
      matchWhere(getRows, relation.table, child, obj.every as Row),
    );
  }
  if ('none' in obj) {
    return children.every(
      (child) => !matchWhere(getRows, relation.table, child, obj.none as Row),
    );
  }
  return children.some((child) =>
    matchWhere(getRows, relation.table, child, obj),
  );
}

function sortRows(rows: Row[], orderBy: unknown): Row[] {
  if (!orderBy) return rows;
  const list = Array.isArray(orderBy) ? orderBy : [orderBy];
  return rows.slice().sort((left, right) => {
    for (const item of list) {
      if (typeof item !== 'object' || item === null) continue;
      for (const [field, direction] of Object.entries(item as Row)) {
        const result = compareValues(left[field], right[field]);
        if (result !== 0) return direction === 'desc' ? -result : result;
      }
    }
    return 0;
  });
}

function applyDistinct(rows: Row[], args: Record<string, unknown>): Row[] {
  const distinct = args.distinct;
  if (!Array.isArray(distinct) || distinct.length === 0) return rows;
  const seen = new Set<string>();
  const result: Row[] = [];
  for (const row of rows) {
    const key = JSON.stringify(distinct.map((field) => row[String(field)]));
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(row);
  }
  return result;
}

function project(
  getRows: GetRows,
  table: string,
  row: Row,
  args: Record<string, unknown>,
): Row {
  const select = args.select;
  if (select && typeof select === 'object') {
    const out: Row = {};
    for (const [key, enabled] of Object.entries(select as Row)) {
      if (!enabled) continue;
      const relation = RELATIONS[table]?.[key];
      if (relation) {
        out[key] = includeRelation(
          getRows,
          relation,
          row,
          typeof enabled === 'object'
            ? (enabled as Record<string, unknown>)
            : true,
        );
      } else {
        out[key] = clone(row[key]);
      }
    }
    return out;
  }
  const out = clone(row);
  const include = args.include;
  if (include && typeof include === 'object') {
    for (const [key, spec] of Object.entries(include as Row)) {
      if (!spec) continue;
      const relation = RELATIONS[table]?.[key];
      if (!relation) continue;
      out[key] = includeRelation(
        getRows,
        relation,
        row,
        typeof spec === 'object' ? (spec as Record<string, unknown>) : true,
      );
    }
  }
  return out;
}

function includeRelation(
  getRows: GetRows,
  relation: Relation,
  row: Row,
  spec: true | Record<string, unknown>,
): unknown {
  const options = spec === true ? {} : spec;
  if (relation.kind === 'belongsTo') {
    const target = getRows(relation.table).find(
      (candidate) => candidate.id === row[relation.fk],
    );
    if (!target) return null;
    return project(getRows, relation.table, target, options);
  }
  let children = getRows(relation.table).filter(
    (candidate) => candidate[relation.fk] === row.id,
  );
  if (options.where && typeof options.where === 'object') {
    children = children.filter((child) =>
      matchWhere(getRows, relation.table, child, options.where as Row),
    );
  }
  children = sortRows(children, options.orderBy);
  if (typeof options.take === 'number') {
    children = children.slice(0, options.take);
  }
  return children.map((child) =>
    project(getRows, relation.table, child, options),
  );
}

function uniqueError(table: string, fields: string[]): Error {
  return Object.assign(new Error(`Unique constraint failed on ${table}`), {
    code: 'P2002',
    meta: { target: fields },
  });
}

function prismaNotFound(table: string, where: unknown): Error {
  return Object.assign(new Error(`Record not found in ${table}`), {
    code: 'P2025',
    meta: { where },
  });
}
