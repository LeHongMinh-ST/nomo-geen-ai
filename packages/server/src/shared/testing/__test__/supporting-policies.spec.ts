import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { LocalAiProvider } from '../../../modules/ai-gateway/infrastructure/local-ai.provider.js';
import {
  detectImageMime,
  validateMediaUpload,
} from '../../../modules/media-assets/domain/media-policy.js';
import {
  assertPublishable,
  prioritizeByRegion,
} from '../../../modules/news/domain/news-article.js';
import {
  defaultPriority,
  shouldCreateNotification,
} from '../../../modules/notifications/domain/notification.js';
import {
  alertAppliesToLocation,
  normalizeAlert,
} from '../../../modules/weather/domain/weather.js';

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
      communeCodes: ['00004'],
      type: 'HEAVY_RAIN',
      severity: 'WARNING',
      title: 'Mưa lớn',
      message: 'Có mưa lớn',
      validFrom: new Date('2026-12-17T00:00:00Z'),
      validTo: new Date('2026-12-18T00:00:00Z'),
      source: 'test',
    });
    expect(alert.type).toBe('HEAVY_RAIN');
    expect(alertAppliesToLocation(alert, '01', '00004')).toBe(true);
    expect(alertAppliesToLocation(alert, '79', '26743')).toBe(false);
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

  it('local AI extractor detects canonical intents', async () => {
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
    const careInGarden = await provider.extract('Tưới nước vườn nhà');
    expect(careInGarden.items).toEqual([
      expect.objectContaining({
        intent: 'log_care_event',
        slots: expect.objectContaining({ eventType: 'watering' }),
      }),
    ]);
    const weedingInGarden = await provider.extract('Làm cỏ khu vườn');
    expect(weedingInGarden.items).toEqual([
      expect.objectContaining({
        intent: 'log_care_event',
        slots: expect.objectContaining({ eventType: 'weeding' }),
      }),
    ]);
    const application = await provider.extract('Phun thuốc trừ sâu cho cải');
    expect(
      application.items.some(
        (item) => item.intent === 'record_input_application',
      ),
    ).toBe(true);
    const safety = await provider.extract(
      'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
    );
    expect(safety.items.some((item) => item.intent === 'safety_check')).toBe(
      true,
    );
    const plan = await provider.extract(
      'Tôi muốn bắt đầu trồng rau cải, nên làm thế nào?',
    );
    expect(plan.items.some((item) => item.intent === 'request_care_plan')).toBe(
      true,
    );
    const declare = await provider.extract(
      'Khai báo hồ sơ vườn: diện tích 20 m2, đất thịt, nước giếng khoan',
    );
    expect(
      declare.items.some((item) => item.intent === 'declare_farm_profile'),
    ).toBe(true);
    expect(
      declare.items.some((item) => item.intent === 'create_crop_planting'),
    ).toBe(false);
    const update = await provider.extract('Cập nhật hồ sơ vườn đổi nguồn nước');
    expect(
      update.items.some((item) => item.intent === 'update_farm_profile'),
    ).toBe(true);
    const livestock = await provider.extract('Hôm nay tôi nuôi 10 con gà');
    expect(livestock.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          intent: 'create_crop_planting',
          slots: expect.objectContaining({
            stockCount: 10,
            siteType: 'CHUONG',
          }),
        }),
      ]),
    );
    const aqua = await provider.extract('Tôi thả 200 con cá rô phi xuống ao');
    expect(aqua.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          intent: 'create_crop_planting',
          slots: expect.objectContaining({
            stockCount: 200,
            siteType: 'AO',
          }),
        }),
      ]),
    );
    const question = await provider.extract(
      'Sâu tơ trên cải ngọt xử lý thế nào?',
    );
    expect(question.items.some((item) => item.intent === 'ask_question')).toBe(
      true,
    );
    const uncertain = await provider.extract('ừm');
    expect(uncertain.items.some((item) => item.intent === 'uncertain')).toBe(
      true,
    );
  });

  it('local AI extractor routes farm profile declarations and updates', async () => {
    const provider = new LocalAiProvider(new ConfigService({}));
    const declared = await provider.extract(
      'Khai báo hồ sơ vườn nhà tôi ở Hà Nội, diện tích 120 m2, đất thịt, nguồn nước giếng khoan, mục đích trồng rau',
    );
    const declare = declared.items.find(
      (item) => item.intent === 'declare_farm_profile',
    );
    expect(declare?.slots).toMatchObject({
      areaM2: 120,
      soilType: 'đất thịt',
      waterSource: 'giếng khoan',
      purpose: 'trồng rau',
    });
    expect(
      declared.items.some((item) => item.intent === 'create_crop_planting'),
    ).toBe(false);

    const updated = await provider.extract(
      'Cập nhật hồ sơ vườn: diện tích 150 m2',
    );
    expect(
      updated.items.some((item) => item.intent === 'update_farm_profile'),
    ).toBe(true);
    const updatedByArea = await provider.extract(
      'Cập nhật diện tích vườn: 150 m2',
    );
    expect(
      updatedByArea.items.some((item) => item.intent === 'update_farm_profile'),
    ).toBe(true);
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
