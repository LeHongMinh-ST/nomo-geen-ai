import { describe, expect, it } from 'vitest';
import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import {
  AnswerCache,
  answerCacheKey,
  isGeneralQuestion,
} from '../answer-cache.js';

function snapshot(): ContextSnapshot {
  return {
    version: 'context.v1',
    builtAt: '2026-12-23T00:00:00.000Z',
    household: {
      householdId: 'hh',
      provinceCode: '01',
      communeCode: '00004',
      goals: [],
      sensitiveGroups: [],
    },
    farm: null,
    sites: [],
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
}

describe('isGeneralQuestion', () => {
  it('nhận câu kiến thức chung không phụ thuộc hộ, ảnh, thời gian', () => {
    expect(
      isGeneralQuestion('Cách phòng trừ sâu tơ trên rau họ cải?', {
        snapshot: snapshot(),
        speciesIds: ['CROP_CABBAGE_SWEET'],
      }),
    ).toBe(false);
    expect(
      isGeneralQuestion('Cách phòng trừ sâu tơ trên rau họ cải?', {
        snapshot: snapshot(),
        speciesIds: ['CROP_TOMATO'],
      }),
    ).toBe(true);
  });

  it('không coi câu có vườn của tôi, hôm nay, ảnh hay ảnh chẩn đoán là câu chung', () => {
    for (const question of [
      'Vườn của tôi bị sâu, xử lý sao?',
      'Hôm nay tưới rau thế nào?',
      'Rau của tôi bị vàng lá',
    ]) {
      expect(isGeneralQuestion(question, { snapshot: snapshot() })).toBe(false);
    }
    expect(
      isGeneralQuestion('Cách phòng trừ sâu tơ?', {
        snapshot: snapshot(),
        diagnosis: { label: 'Sâu tơ' },
      }),
    ).toBe(false);
  });
});

describe('answerCacheKey', () => {
  const knowledge = [
    { id: 'k1', version: 1, chunkId: 'c1', excerpt: 'Phòng trừ sâu tơ.' },
  ];

  it('đổi khoá khi câu, loài, vùng hoặc nội dung tài liệu đổi', () => {
    const base = answerCacheKey({
      question: 'Sâu tơ?',
      speciesIds: ['CROP_CABBAGE_SWEET'],
      regionCode: '01',
      communeCode: '00004',
      knowledge,
    });
    expect(
      answerCacheKey({
        question: 'sâu tơ ?',
        speciesIds: ['CROP_CABBAGE_SWEET'],
        regionCode: '01',
        communeCode: '00004',
        knowledge,
      }),
    ).toBe(base);
    expect(
      answerCacheKey({
        question: 'Sâu tơ?',
        speciesIds: ['CROP_TOMATO'],
        regionCode: '01',
        communeCode: '00004',
        knowledge,
      }),
    ).not.toBe(base);
    expect(
      answerCacheKey({
        question: 'Sâu tơ?',
        speciesIds: ['CROP_CABBAGE_SWEET'],
        regionCode: '01',
        communeCode: '00004',
        knowledge: [
          {
            ...(knowledge[0] ?? {}),
            id: 'k1',
            version: 1,
            chunkId: 'c1',
            excerpt: 'Hướng dẫn mới.',
          },
        ],
      }),
    ).not.toBe(base);
  });

  it('keeps a negated question in a different cache entry', () => {
    const base = {
      speciesIds: ['CROP_CABBAGE_SWEET'],
      regionCode: '01',
      communeCode: '00004',
      knowledge,
    };
    expect(
      answerCacheKey({ ...base, question: 'Tưới cải ngọt thế nào?' }),
    ).not.toBe(
      answerCacheKey({ ...base, question: 'Không tưới cải ngọt thế nào?' }),
    );
  });
});

describe('AnswerCache', () => {
  it('hết hạn sau 24 giờ và giữ tối đa 500 mục', () => {
    let now = 0;
    const cache = new AnswerCache({ now: () => now, maxEntries: 2 });
    const value = {
      conclusion: 'Trả lời',
      steps: [],
      citedKnowledgeIds: ['k1'],
      modelVersion: 'm',
      promptVersion: 'p',
    };
    cache.set('a', value);
    cache.set('b', value);
    cache.set('c', value);
    expect(cache.size).toBe(2);
    expect(cache.get('a')).toBeNull();
    expect(cache.get('c')).not.toBeNull();
    now = 24 * 60 * 60 * 1000 + 1;
    expect(cache.get('c')).toBeNull();
  });
});
