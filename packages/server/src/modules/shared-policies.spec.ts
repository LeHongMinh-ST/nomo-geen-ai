import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { LocalAiProvider } from './ai-gateway/infrastructure/local-ai.provider.js';
import {
  detectImageMime,
  validateMediaUpload,
} from './media-assets/domain/media-policy.js';
import {
  assertPublishable,
  prioritizeByRegion,
} from './news/domain/news-article.js';
import {
  defaultPriority,
  shouldCreateNotification,
} from './notifications/domain/notification.js';
import {
  alertAppliesToLocation,
  normalizeAlert,
} from './weather/domain/weather.js';

describe('Supporting domain policies', () => {
  it('validates image magic bytes', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
    expect(detectImageMime(png)).toBe('image/png');
    expect(
      validateMediaUpload({
        purpose: 'DIAGNOSIS_PHOTO',
        mime: 'image/png',
        data: png,
      }).mime,
    ).toBe('image/png');
    expect(() =>
      validateMediaUpload({
        purpose: 'DIAGNOSIS_PHOTO',
        mime: 'image/jpeg',
        data: Buffer.from('not image'),
      }),
    ).toThrow();
  });

  it('normalizes and scopes weather alerts', () => {
    const alert = normalizeAlert({
      provinceCodes: ['01'],
      communeCodes: ['00001'],
      type: 'HEAVY_RAIN',
      severity: 'WARNING',
      title: 'Mưa lớn',
      message: 'Có mưa lớn',
      validFrom: new Date('2026-12-17T00:00:00Z'),
      validTo: new Date('2026-12-18T00:00:00Z'),
      source: 'test',
    });
    expect(alert.type).toBe('HEAVY_RAIN');
    expect(alertAppliesToLocation(alert, '01', '00001')).toBe(true);
    expect(alertAppliesToLocation(alert, '79', '26734')).toBe(false);
  });

  it('prioritizes local news before national and requires sources', () => {
    const ordered = prioritizeByRegion(
      [
        { id: 'national', regionCodes: [] },
        { id: 'local', regionCodes: ['01'] },
      ],
      '01',
    );
    expect(ordered.map((item) => item.id)).toEqual(['local', 'national']);
    expect(() =>
      assertPublishable({
        title: 'Tin',
        summary: 'Tóm tắt',
        bodyBlocks: [{ text: 'Nội dung' }],
        sources: [],
      }),
    ).toThrow(/nguồn/i);
  });

  it('respects notification preferences except urgent alerts', () => {
    const normal = shouldCreateNotification({
      category: 'WEATHER_ALERT',
      priority: defaultPriority('WEATHER_ALERT', 'WATCH'),
      preferences: {
        notifyWeather: false,
        notifyDiagnosis: true,
        notifyCapture: true,
      },
    });
    expect(normal).toBe(false);
    expect(
      shouldCreateNotification({
        category: 'WEATHER_ALERT',
        priority: defaultPriority('WEATHER_ALERT', 'SEVERE'),
        preferences: {
          notifyWeather: false,
          notifyDiagnosis: true,
          notifyCapture: true,
        },
      }),
    ).toBe(true);
  });

  it('local AI extractor detects planting, care and unsafe intents', async () => {
    const provider = new LocalAiProvider(new ConfigService({}));
    const planting = await provider.extract(
      'Hôm nay trồng 1 luống cải ngọt diện tích 10 m2',
    );
    expect(
      planting.items.some((item) => item.intent === 'create_crop_planting'),
    ).toBe(true);
    const care = await provider.extract('Tưới nước cho luống cải hôm nay');
    expect(care.items.some((item) => item.intent === 'log_care_event')).toBe(
      true,
    );
    const unsafe = await provider.extract('Phun thuốc trừ sâu cho cải');
    expect(unsafe.items.some((item) => item.intent === 'unsafe_action')).toBe(
      true,
    );
  });

  it('local LLM only cites supplied approved knowledge', async () => {
    const provider = new LocalAiProvider(new ConfigService({}));
    const answer = await provider.generateAnswer({
      question: 'Sâu tơ?',
      knowledge: [
        {
          id: 'kb-1',
          version: 1,
          title: 'Phòng trừ sâu tơ',
          summary: 'Bắt sâu thủ công',
          excerpt: 'Kiểm tra mặt dưới lá',
          kind: 'PEST_DISEASE',
        },
      ],
    });
    expect(answer.citedKnowledgeIds).toEqual(['kb-1']);
    expect(answer.conclusion).toContain('Phòng trừ sâu tơ');
  });
});
