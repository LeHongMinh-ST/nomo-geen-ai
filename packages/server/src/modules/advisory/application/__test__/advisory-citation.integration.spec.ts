import type { KnowledgeItem } from '@prisma/client';
import { PrismaClient } from '@prisma/client';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type {
  EmbeddingPort,
  LlmAnswer,
  LlmAnswerInput,
  LlmPort,
  RerankerPort,
} from '../../../../platform/ai-gateway/domain/ai.ports.js';
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import { normalizeText } from '../../../../shared/text/text.util.js';
import { HouseholdService } from '../../../access-household/application/household.service.js';
import { PrismaAccessRepository } from '../../../access-household/infrastructure/prisma-access.repository.js';
import { KnowledgeService } from '../../../knowledge/application/knowledge.service.js';
import { KnowledgeSearchService } from '../../../knowledge/application/knowledge-search.service.js';
import { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import { UnansweredQuestionService } from '../../../knowledge/application/unanswered-question.service.js';
import {
  type KnowledgeScope,
  SEARCH_STOPWORDS,
} from '../../../knowledge/domain/knowledge.js';
import type {
  ChunkIndexHit,
  KnowledgeChunkIndexPort,
} from '../../../knowledge/domain/knowledge-search.port.js';
import { PrismaKnowledgeRepository } from '../../../knowledge/infrastructure/prisma-knowledge.repository.js';
import type { SafetyDecisionPort } from '../../../safety-decision/domain/safety-decision.port.js';
import { PrismaAdvisoryRepository } from '../../infrastructure/prisma-advisory.repository.js';
import { AdvisoryService } from '../advisory.service.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;
const NOW = new Date('2026-12-21T03:00:00.000Z');
const TEST_CLOCK = { now: () => NOW };

interface SeededKnowledge {
  id: string;
  title: string;
  summary: string;
  content: string;
  scope: KnowledgeScope;
  status: 'APPROVED' | 'DRAFT' | 'RETIRED';
  version?: number;
  sources?: Array<{ title: string }>;
  updatedAt?: Date;
}

class LexicalChunkIndex implements KnowledgeChunkIndexPort {
  constructor(private readonly items: KnowledgeItem[]) {}

  async upsertChunks() {
    return { chunks: 0 };
  }

  async vectorSearch(): Promise<ChunkIndexHit[]> {
    return [];
  }

  async lexicalSearch(input: {
    query: string;
    knowledgeItemIds: string[];
    limit: number;
  }): Promise<ChunkIndexHit[]> {
    const queryTokens = new Set(
      normalizeText(input.query)
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length >= 2 && !SEARCH_STOPWORDS.has(token)),
    );
    const hits: ChunkIndexHit[] = [];
    const byId = new Map(this.items.map((item) => [item.id, item] as const));
    for (const id of input.knowledgeItemIds) {
      const item = byId.get(id);
      if (!item) continue;
      const haystack = new Set(
        normalizeText(
          `${item.title} ${item.summary} ${JSON.stringify(item.content)}`,
        ).split(/[^a-z0-9]+/),
      );
      const matched = [...queryTokens].filter((token) =>
        haystack.has(token),
      ).length;
      if (matched === 0) continue;
      hits.push({
        chunkId: `chunk:${item.id}`,
        knowledgeItemId: item.id,
        knowledgeVersion: item.version,
        content: `${item.summary}\n${item.title}`,
        metadata: {},
        lexicalScore: matched / Math.max(1, queryTokens.size),
      });
    }
    hits.sort(
      (left, right) => (right.lexicalScore ?? 0) - (left.lexicalScore ?? 0),
    );
    return hits.slice(0, input.limit);
  }
}

describeDb('Advisory citation + region scope integration (#65)', () => {
  let rawClient: PrismaClient;
  let prisma: PrismaService;
  let advisory: AdvisoryService;
  let knowledgeRepo: PrismaKnowledgeRepository;
  let catalog: ReferenceCatalogService;
  let llmInputs: LlmAnswerInput[];
  let llmResponder: (input: LlmAnswerInput) => LlmAnswer;
  let indexItems: KnowledgeItem[];

  const created = {
    accounts: [] as string[],
    households: [] as string[],
    knowledgeItems: [] as string[],
    questions: [] as string[],
    referenceEntries: [] as string[],
  };

  beforeAll(async () => {
    rawClient = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await rawClient.$connect();
    prisma = rawClient as unknown as PrismaService;
    knowledgeRepo = new PrismaKnowledgeRepository(prisma);
    catalog = new ReferenceCatalogService(knowledgeRepo);
    await catalog.ensureDefaultCatalog();
  });

  afterAll(async () => {
    await rawClient.$disconnect();
  });

  beforeEach(async () => {
    llmInputs = [];
    indexItems = [];
    llmResponder = (input) => {
      const first = input.knowledge[0];
      return {
        conclusion: first
          ? `Theo tri thức đã duyệt “${first.title}”: ${first.summary}`
          : '',
        steps: ['Kiểm tra mặt dưới lá.'],
        citedKnowledgeIds: first ? [first.id] : [],
        citedChunkIds: first?.chunkId ? [first.chunkId] : [],
        modelVersion: 'test-llm',
        promptVersion: 'test-prompt.v1',
      };
    };
    const index = new LexicalChunkIndex(indexItems);
    const embedding: EmbeddingPort = {
      embed: vi.fn(async () => {
        throw Object.assign(new Error('embedding offline'), {
          code: 'EMBEDDING_ROUTE_NOT_CONFIGURED',
        });
      }),
    } as unknown as EmbeddingPort;
    const reranker: RerankerPort = {
      rerank: vi.fn(async () => {
        throw new Error('no reranker');
      }),
    } as unknown as RerankerPort;
    const search = new KnowledgeSearchService(
      knowledgeRepo,
      index,
      embedding,
      reranker,
      TEST_CLOCK,
    );
    const households = new HouseholdService(new PrismaAccessRepository(prisma));
    const knowledge = new KnowledgeService(
      knowledgeRepo,
      new UnansweredQuestionService(knowledgeRepo),
    );
    const llm: LlmPort = {
      generateAnswer: vi.fn(async (input: LlmAnswerInput) => {
        llmInputs.push(input);
        return llmResponder(input);
      }),
    };
    const safety: SafetyDecisionPort = {
      evaluatePreHarvest: vi.fn(async () => ({
        available: false,
        verdict: null,
        dataCompleteness: 'MISSING' as const,
        reasonCodes: ['SAFETY_MODULE_UNAVAILABLE'],
        evidenceRefs: [],
        policyVersion: 'safety.test.v1',
      })),
    } as unknown as SafetyDecisionPort;
    advisory = new AdvisoryService(
      new PrismaAdvisoryRepository(prisma),
      households,
      knowledge,
      search,
      catalog,
      llm,
      safety,
    );
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (created.knowledgeItems.length > 0) {
      await prisma.knowledgeItem.deleteMany({
        where: { id: { in: created.knowledgeItems } },
      });
    }
    if (created.referenceEntries.length > 0) {
      await prisma.referenceEntry.deleteMany({
        where: { code: { in: created.referenceEntries } },
      });
    }
    if (created.questions.length > 0) {
      await prisma.unansweredQuestion.deleteMany({
        where: { question: { in: created.questions } },
      });
    }
    for (const householdId of created.households) {
      await prisma.unansweredQuestion.deleteMany({
        where: { context: { path: ['householdId'], equals: householdId } },
      });
    }
    if (created.households.length > 0) {
      await prisma.household.deleteMany({
        where: { id: { in: created.households } },
      });
    }
    if (created.accounts.length > 0) {
      await prisma.account.deleteMany({
        where: { id: { in: created.accounts } },
      });
    }
    created.knowledgeItems = [];
    created.questions = [];
    created.accounts = [];
    created.households = [];
    created.referenceEntries = [];
  });

  async function seedHousehold(provinceCode = '01', communeCode = '00004') {
    const accountId = uuidv7();
    const householdId = uuidv7();
    await prisma.account.create({
      data: {
        id: accountId,
        loginIdentifier: `cit-${accountId}@local`,
        passwordHash: 'not-used',
        role: 'USER',
        status: 'ACTIVE',
      },
    });
    await prisma.household.create({
      data: {
        id: householdId,
        ownerAccountId: accountId,
        displayName: 'Hộ kiểm thử citation',
        provinceCode,
        communeCode,
        status: 'ARCHIVED',
      },
    });
    created.accounts.push(accountId);
    created.households.push(householdId);
    return householdId;
  }

  async function seedKnowledge(input: SeededKnowledge): Promise<KnowledgeItem> {
    const item = await prisma.knowledgeItem.create({
      data: {
        id: input.id,
        kind: 'PEST_DISEASE',
        title: input.title,
        summary: input.summary,
        content: [{ text: input.content }],
        scope: input.scope as object,
        sources: (input.sources ?? [
          { title: 'Hướng dẫn IPM rau ăn lá' },
        ]) as object,
        status: input.status,
        version: input.version ?? 1,
        validFrom: null,
        validTo: null,
        authorId: uuidv7(),
        approvedBy: input.status === 'APPROVED' ? uuidv7() : null,
        approvedAt: input.status === 'APPROVED' ? NOW : null,
        updatedAt: input.updatedAt ?? NOW,
      },
    });
    created.knowledgeItems.push(item.id);
    indexItems.push(item);
    return item;
  }

  it('returns citation title + scope + updatedAt + chunkId and drops non-approved/non-retrieved items', async () => {
    const householdId = await seedHousehold();
    const commune = await seedKnowledge({
      id: uuidv7(),
      title: 'Phòng trừ sâu tơ tại xã Ba Đình',
      summary: 'Bắt sâu thủ công và theo dõi mặt dưới lá.',
      content: 'Kiểm tra mặt dưới lá vào sáng sớm.',
      scope: { communeCodes: ['00004'], regionCodes: ['01'] },
      status: 'APPROVED',
      version: 2,
      sources: [{ title: 'Hướng dẫn IPM rau ăn lá' }],
      updatedAt: new Date('2026-12-20T00:00:00.000Z'),
    });
    await seedKnowledge({
      id: uuidv7(),
      title: 'Phòng trừ sâu tơ tỉnh Hà Nội',
      summary: 'Bắt sâu thủ công cho cải ngọt.',
      content: 'Kiểm tra mặt dưới lá.',
      scope: { regionCodes: ['01'] },
      status: 'APPROVED',
    });
    await seedKnowledge({
      id: uuidv7(),
      title: 'Phòng trừ sâu tơ toàn quốc',
      summary: 'Bắt sâu thủ công cho cải ngọt.',
      content: 'Kiểm tra mặt dưới lá.',
      scope: { all: true },
      status: 'APPROVED',
    });
    const draft = await seedKnowledge({
      id: uuidv7(),
      title: 'Bản nháp phòng trừ sâu tơ',
      summary: 'Bắt sâu thủ công cho cải ngọt.',
      content: 'Kiểm tra mặt dưới lá.',
      scope: { regionCodes: ['01'] },
      status: 'DRAFT',
    });
    const otherRegion = await seedKnowledge({
      id: uuidv7(),
      title: 'Phòng trừ sâu tơ Hồ Chí Minh',
      summary: 'Bắt sâu thủ công cho cải ngọt.',
      content: 'Kiểm tra mặt dưới lá.',
      scope: { regionCodes: ['79'] },
      status: 'APPROVED',
    });
    llmResponder = () => ({
      conclusion: 'Theo tri thức đã duyệt.',
      steps: ['Bắt sâu thủ công.'],
      citedKnowledgeIds: [commune.id],
      citedChunkIds: [
        `chunk:${commune.id}`,
        `chunk:${draft.id}`,
        `chunk:${otherRegion.id}`,
        'chunk:not-retrieved',
      ],
      modelVersion: 'test-llm',
      promptVersion: 'test-prompt.v1',
    });

    const question = 'Sâu tơ trên cải ngọt xử lý thế nào?';
    created.questions.push(question);
    const answer = await advisory.generateAnswer(
      { householdId },
      { question, speciesId: 'CROP_CABBAGE_SWEET' },
    );

    expect(answer.answerKind).toBe('GROUNDED');
    expect(answer.citations).toEqual([
      {
        knowledgeItemId: commune.id,
        version: 2,
        title: 'Phòng trừ sâu tơ tại xã Ba Đình',
        chunkId: `chunk:${commune.id}`,
        kind: 'PEST_DISEASE',
        sources: [{ title: 'Hướng dẫn IPM rau ăn lá' }],
        scope: { communeCodes: ['00004'], regionCodes: ['01'] },
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
    ]);
    expect(answer.text).toContain('Phạm vi dữ liệu');
    expect(answer.text).toContain('cấp xã (00004)');
    expect(answer.text).not.toContain('Hồ Chí Minh');
    expect(llmInputs[0]?.knowledge.map((item) => item.id)).not.toContain(
      draft.id,
    );
    expect(llmInputs[0]?.knowledge.map((item) => item.id)).not.toContain(
      otherRegion.id,
    );
  });

  it('prefers commune/province sources over national and states the data level', async () => {
    const householdId = await seedHousehold();
    const national = await seedKnowledge({
      id: uuidv7(),
      title: 'Tưới nước cho rau ăn lá toàn quốc',
      summary: 'Tưới sáng sớm để lá khô trước tối.',
      content: 'Tưới gốc vào sáng sớm.',
      scope: { all: true },
      status: 'APPROVED',
      version: 1,
    });
    const province = await seedKnowledge({
      id: uuidv7(),
      title: 'Tưới nước cho rau ăn lá tỉnh Hà Nội',
      summary: 'Tưới sáng sớm để lá khô trước tối.',
      content: 'Tưới gốc vào sáng sớm.',
      scope: { regionCodes: ['01'] },
      status: 'APPROVED',
      version: 1,
    });
    const commune = await seedKnowledge({
      id: uuidv7(),
      title: 'Tưới nước cho rau ăn lá xã Ba Đình',
      summary: 'Tưới sáng sớm để lá khô trước tối.',
      content: 'Tưới gốc vào sáng sớm.',
      scope: { communeCodes: ['00004'], regionCodes: ['01'] },
      status: 'APPROVED',
      version: 1,
    });

    const question = 'Tưới nước cho rau ăn lá thế nào?';
    created.questions.push(question);
    const answer = await advisory.generateAnswer({ householdId }, { question });

    expect(answer.answerKind).toBe('GROUNDED');
    expect(
      (answer.citations as Array<{ knowledgeItemId: string }>).map(
        (citation) => citation.knowledgeItemId,
      ),
    ).toEqual([commune.id]);
    expect(answer.text).toContain('cấp xã (00004)');
    expect(llmInputs[0]?.knowledge.map((item) => item.id)).toEqual(
      expect.arrayContaining([commune.id, province.id, national.id]),
    );
    expect(llmInputs[0]?.knowledge[0]?.id).toBe(commune.id);
  });

  it('answers cross-region questions only with that region scope or falls back honestly', async () => {
    const householdId = await seedHousehold('01', '00004');
    const hanoi = await seedKnowledge({
      id: uuidv7(),
      title: 'Xử lý mưa lớn tại Hà Nội',
      summary: 'Khơi thông rãnh thoát nước tại Hà Nội.',
      content: 'Khơi thông rãnh thoát nước.',
      scope: { regionCodes: ['01'] },
      status: 'APPROVED',
    });
    const hcm = await seedKnowledge({
      id: uuidv7(),
      title: 'Xử lý mưa lớn tại Hồ Chí Minh',
      summary: 'Khơi thông rãnh thoát nước tại Hồ Chí Minh.',
      content: 'Khơi thông rãnh thoát nước.',
      scope: { regionCodes: ['79'] },
      status: 'APPROVED',
    });

    const crossQuestion = 'Mưa lớn tại Hồ Chí Minh xử lý thế nào?';
    created.questions.push(crossQuestion);
    const crossAnswer = await advisory.generateAnswer(
      { householdId },
      { question: crossQuestion },
    );
    expect(crossAnswer.answerKind).toBe('GROUNDED');
    expect(crossAnswer.citations).toEqual([
      expect.objectContaining({
        knowledgeItemId: hcm.id,
        title: 'Xử lý mưa lớn tại Hồ Chí Minh',
        scope: { regionCodes: ['79'] },
      }),
    ]);
    expect(crossAnswer.text).toContain('cấp tỉnh (79)');
    expect(
      (crossAnswer.citations as Array<{ knowledgeItemId: string }>).some(
        (citation) => citation.knowledgeItemId === hanoi.id,
      ),
    ).toBe(false);

    const missingQuestion = 'Mưa lớn tại Đà Nẵng xử lý thế nào?';
    created.questions.push(missingQuestion);
    const missingAnswer = await advisory.generateAnswer(
      { householdId },
      { question: missingQuestion },
    );
    expect(missingAnswer.answerKind).toBe('FALLBACK');
    expect(missingAnswer.citations).toEqual([]);
    expect(missingAnswer.text).toContain('chưa có thông tin chắc chắn');
    expect(missingAnswer.text).not.toMatch(/an toàn/i);
    const unanswered = await prisma.unansweredQuestion.findFirst({
      where: { question: missingQuestion },
    });
    expect(unanswered?.context).toMatchObject({
      provinceCode: '48',
      householdProvinceCode: '01',
      reason: 'NO_APPROVED_KNOWLEDGE_FOR_REGION',
    });
  });

  it('uses cross-region wording when only national content matches another province', async () => {
    const householdId = await seedHousehold('01', '00004');
    await seedKnowledge({
      id: uuidv7(),
      title: 'Tưới nước cho rau ăn lá toàn quốc',
      summary: 'Tưới sáng sớm để lá khô trước tối.',
      content: 'Tưới gốc vào sáng sớm.',
      scope: { all: true },
      status: 'APPROVED',
    });

    const question = 'Tưới nước cho rau ăn lá tại Hồ Chí Minh thế nào?';
    created.questions.push(question);
    const answer = await advisory.generateAnswer({ householdId }, { question });

    expect(answer.answerKind).toBe('GROUNDED');
    expect(answer.text).toContain('khu vực bạn hỏi (mã tỉnh 79)');
    expect(answer.text).not.toContain('vùng mình');
  });

  it('falls back and records AMBIGUOUS_REGION when a ward name matches multiple provinces', async () => {
    const householdId = await seedHousehold('01', '00004');
    for (const [code, parentCode] of [
      ['90001', '01'],
      ['90002', '79'],
    ] as const) {
      await prisma.referenceEntry.create({
        data: {
          id: uuidv7(),
          kind: 'COMMUNE',
          code,
          name: 'Xã Trùng Địa Danh',
          normalizedName: normalizeText('Xã Trùng Địa Danh'),
          parentCode,
          aliases: ['Trùng Địa Danh'],
          isGeneric: false,
        },
      });
      created.referenceEntries.push(code);
    }
    await seedKnowledge({
      id: uuidv7(),
      title: 'Phòng trừ sâu tơ trên cải ngọt tại xã Trùng Địa Danh',
      summary: 'Sâu tơ trên cải ngọt tại xã Trùng Địa Danh: bắt sâu thủ công.',
      content: 'Kiểm tra mặt dưới lá vào sáng sớm.',
      scope: {
        communeCodes: ['00004'],
        regionCodes: ['01'],
        speciesIds: ['CROP_CABBAGE_SWEET'],
      },
      status: 'APPROVED',
    });

    const question =
      'Sâu tơ trên cải ngọt tại xã Trùng Địa Danh xử lý thế nào?';
    created.questions.push(question);
    const answer = await advisory.generateAnswer(
      { householdId },
      { question, speciesId: 'CROP_CABBAGE_SWEET' },
    );

    expect(answer.answerKind).toBe('FALLBACK');
    expect(answer.citations).toEqual([]);
    expect(answer.text).toContain('chưa có thông tin chắc chắn');
    expect(answer.text).toContain('trùng ở nhiều tỉnh/thành');
    expect(answer.text).not.toMatch(/an toàn/i);
    expect(llmInputs).toHaveLength(0);
    const unanswered = await prisma.unansweredQuestion.findFirst({
      where: { context: { path: ['householdId'], equals: householdId } },
      orderBy: { createdAt: 'desc' },
    });
    expect(unanswered?.context).toMatchObject({
      reason: 'AMBIGUOUS_REGION',
      candidates: expect.arrayContaining([
        'Xã Trùng Địa Danh, Thành phố Hà Nội',
        'Xã Trùng Địa Danh, Thành phố Hồ Chí Minh',
      ]),
    });
  });

  it('falls back and records UnansweredQuestion when no source or all citations are invalid', async () => {
    const householdId = await seedHousehold();
    const item = await seedKnowledge({
      id: uuidv7(),
      title: 'Phòng trừ sâu tơ trên cải ngọt',
      summary: 'Bắt sâu thủ công.',
      content: 'Kiểm tra mặt dưới lá.',
      scope: { regionCodes: ['01'] },
      status: 'APPROVED',
    });

    const emptyQuestion = 'Giá tiêu hôm nay bao nhiêu?';
    created.questions.push(emptyQuestion);
    const emptyAnswer = await advisory.generateAnswer(
      { householdId },
      { question: emptyQuestion },
    );
    expect(emptyAnswer.answerKind).toBe('FALLBACK');
    expect(emptyAnswer.citations).toEqual([]);
    expect(
      await prisma.unansweredQuestion.findFirst({
        where: { question: emptyQuestion },
      }),
    ).not.toBeNull();

    llmResponder = () => ({
      conclusion: 'Kết luận bịa.',
      steps: [],
      citedKnowledgeIds: ['fake-kb'],
      citedChunkIds: ['chunk:fake'],
      modelVersion: 'test-llm',
      promptVersion: 'test-prompt.v1',
    });
    const invalidQuestion = 'Sâu tơ trên cải ngọt xử lý thế nào?';
    created.questions.push(invalidQuestion);
    const invalidAnswer = await advisory.generateAnswer(
      { householdId },
      { question: invalidQuestion, speciesId: 'CROP_CABBAGE_SWEET' },
    );
    expect(invalidAnswer.answerKind).toBe('FALLBACK');
    expect(invalidAnswer.citations).toEqual([]);
    expect(llmInputs.at(-1)?.knowledge[0]?.id).toBe(item.id);
    expect(
      await prisma.unansweredQuestion.findFirst({
        where: { question: invalidQuestion },
      }),
    ).not.toBeNull();
  });

  it('redacts PII before storing and listing UnansweredQuestion', async () => {
    const householdId = await seedHousehold();
    const question =
      'Tôi là Nguyễn Thị Lan, số 0912345678, ở Số 12 ngõ 34 đường Nguyễn Trãi. Giá tiêu hôm nay bao nhiêu?';
    const answer = await advisory.generateAnswer({ householdId }, { question });
    expect(answer.answerKind).toBe('FALLBACK');

    const row = await prisma.unansweredQuestion.findFirst({
      where: { context: { path: ['householdId'], equals: householdId } },
      orderBy: { createdAt: 'desc' },
    });
    if (row) created.questions.push(row.question);
    expect(row).not.toBeNull();
    expect(row?.question).not.toContain('Nguyễn Thị Lan');
    expect(row?.question).not.toContain('0912345678');
    expect(row?.question).not.toContain('Số 12');
    expect(row?.question).not.toContain('Nguyễn Trãi');
    expect(row?.normalizedQuestion).not.toContain('nguyen thi lan');
    expect(row?.normalizedQuestion).not.toContain('0912345678');
    expect(row?.normalizedQuestion).not.toContain('nguyen trai');

    const listed = await new UnansweredQuestionService(knowledgeRepo).list();
    const listedRow = listed.find((item) => item.id === row?.id);
    expect(listedRow?.question).toBe(row?.question);
    expect(listedRow?.question).not.toContain('Nguyễn Thị Lan');
  });

  it('reuses a general answer across households, isolates a growing household, and invalidates when knowledge changes', async () => {
    const question = 'Sâu tơ trên cải ngọt xử lý thế nào?';
    created.questions.push(question);
    const item = await seedKnowledge({
      id: uuidv7(),
      title: 'Phòng trừ sâu tơ',
      summary: 'Bắt sâu thủ công trên cải ngọt.',
      content: 'Kiểm tra mặt dưới lá.',
      scope: { all: true },
      status: 'APPROVED',
    });
    llmResponder = (input) => {
      const first = input.knowledge[0];
      return {
        conclusion: first
          ? `Theo tri thức đã duyệt “${first.title}”: ${first.summary}`
          : '',
        steps: ['Kiểm tra mặt dưới lá.'],
        citedKnowledgeIds: first ? [first.id] : [],
        citedChunkIds: first?.chunkId ? [first.chunkId] : [],
        modelVersion: 'test-llm',
        promptVersion: 'test-prompt.v1',
      };
    };

    const h1 = await seedHousehold();
    const h2 = await seedHousehold();
    const first = await advisory.generateAnswer(
      { householdId: h1 },
      { question },
    );
    const second = await advisory.generateAnswer(
      { householdId: h2 },
      { question },
    );
    expect(first.answerKind).toBe('GROUNDED');
    expect(second.answerKind).toBe('GROUNDED');
    expect(second.cache).toBe('ANSWER');
    expect(second.text).toBe(first.text);
    expect(llmInputs).toHaveLength(1);
    expect(llmInputs[0]?.context).toBeUndefined();
    expect(second.text).not.toContain(h1);
    expect(second.text).not.toContain(h2);
    expect(second.text).not.toContain('Hộ kiểm thử citation');

    const h3 = await seedHousehold();
    const snapshot: ContextSnapshot = {
      version: 'context.v1',
      builtAt: NOW.toISOString(),
      household: {
        householdId: h3,
        provinceCode: '01',
        communeCode: '00004',
        goals: [],
        sensitiveGroups: [],
      },
      farm: null,
      sites: [],
      units: [
        {
          id: 'u-cabbage',
          siteId: 's-cabbage',
          speciesId: 'CROP_CABBAGE_SWEET',
          speciesLabel: 'Cải ngọt',
          catalogStatus: 'VERIFIED',
          variety: null,
          startDate: '2026-12-01',
          status: 'ACTIVE',
        },
      ],
      events: [],
      carePlan: {
        available: false,
        policyVersion: 'care.not-available.v1',
        activePlan: null,
        upcomingTasks: [],
      },
      weather: { available: false, alerts: [] },
      safety: {
        available: false,
        policyVersion: 'safety.not-available.v1',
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
    const own = await advisory.generateAnswer(
      { householdId: h3 },
      { question, contextSnapshot: snapshot },
    );
    expect(own.answerKind).toBe('GROUNDED');
    expect(own.cache).toBeUndefined();
    expect(llmInputs).toHaveLength(2);
    expect(llmInputs[1]?.context).toBeDefined();

    await prisma.knowledgeItem.update({
      where: { id: item.id },
      data: {
        version: 2,
        title: 'Phòng trừ sâu tơ mới',
        summary: 'Bắt sâu thủ công bằng tay.',
        updatedAt: new Date('2026-12-22T00:00:00.000Z'),
      },
    });
    const updated = await advisory.generateAnswer(
      { householdId: h1 },
      { question },
    );
    expect(updated.answerKind).toBe('GROUNDED');
    expect(updated.text).toContain('Phòng trừ sâu tơ mới');
    expect(updated.text).not.toBe(first.text);
    expect(llmInputs).toHaveLength(3);

    await prisma.knowledgeItem.update({
      where: { id: item.id },
      data: {
        status: 'RETIRED',
        updatedAt: new Date('2026-12-23T00:00:00.000Z'),
      },
    });
    const revoked = await advisory.generateAnswer(
      { householdId: h1 },
      { question },
    );
    expect(revoked.answerKind).toBe('FALLBACK');
    expect(revoked.cache).toBeUndefined();
    expect(revoked.text).not.toBe(updated.text);
    expect(llmInputs).toHaveLength(3);
  });
});
