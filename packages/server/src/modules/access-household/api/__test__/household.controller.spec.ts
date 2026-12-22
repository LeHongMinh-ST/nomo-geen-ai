import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { configureApp } from '../../../../shared/config/configure-app.js';
import {
  HOUSEHOLD_GOALS,
  SENSITIVE_GROUPS,
} from '../../../../shared/household/household-profile.js';
import { HouseholdService } from '../../application/household.service.js';
import { HouseholdController } from '../household.controller.js';

const household = {
  id: 'hh-1',
  ownerAccountId: 'acc-1',
  displayName: 'Nguyễn Thị Lan',
  provinceCode: '01',
  communeCode: '00004',
  textScale: 'normal',
  voiceEnabled: true,
  notifyWeather: true,
  notifyDiagnosis: true,
  notifyCapture: true,
  reminderEnabled: true,
  quietHoursStart: null,
  quietHoursEnd: null,
  goals: ['family_food'],
  sensitiveGroups: ['children'],
  safetyProfile: null,
  status: 'ACTIVE',
  createdAt: new Date('2026-12-20T00:00:00.000Z'),
  updatedAt: new Date('2026-12-20T00:00:00.000Z'),
};

describe('HouseholdController contract', () => {
  it('documents extended profile fields and keeps PATCH validation/whitelist', async () => {
    const households = {
      getHouseholdForActor: vi
        .fn()
        .mockResolvedValue({ household, consents: [] }),
      updateHousehold: vi.fn().mockResolvedValue(household),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [HouseholdController],
      providers: [{ provide: HouseholdService, useValue: households }],
    }).compile();
    const app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app);
    const fastify = app.getHttpAdapter().getInstance();
    fastify.addHook(
      'onRequest',
      (request: { user?: unknown }, _reply: unknown, done: () => void) => {
        request.user = {
          accountId: 'acc-1',
          householdId: 'hh-1',
          role: 'USER',
          sessionId: 'sess-1',
        };
        done();
      },
    );
    await app.init();
    await fastify.ready();

    const get = await app.inject({
      method: 'GET',
      url: '/api/v1/households/me',
    });
    expect(get.statusCode).toBe(200);
    expect(get.json()).toMatchObject({
      household: {
        goals: ['family_food'],
        sensitiveGroups: ['children'],
      },
    });
    expect(households.getHouseholdForActor).toHaveBeenCalledWith({
      accountId: 'acc-1',
      householdId: 'hh-1',
      role: 'USER',
      sessionId: 'sess-1',
    });

    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me',
      payload: {
        goals: ['market_sale'],
        sensitiveGroups: ['pregnant'],
      },
    });
    expect(patch.statusCode).toBe(200);
    expect(households.updateHousehold).toHaveBeenCalledWith('hh-1', {
      kind: 'details',
      patch: { goals: ['market_sale'], sensitiveGroups: ['pregnant'] },
    });

    for (const payload of [
      { districtCode: '01001' },
      { districtName: 'Đông Anh' },
      { address: 'Số 12 ngõ 34 đường Nguyễn Trãi' },
      { latitude: 21.028511, longitude: 105.804817 },
      {
        provinceCode: '01',
        communeCode: '00004',
        gps: { lat: 21.03, lon: 105.8 },
      },
    ]) {
      const forbiddenField = await app.inject({
        method: 'PATCH',
        url: '/api/v1/households/me',
        payload,
      });
      expect(forbiddenField.statusCode, JSON.stringify(payload)).toBe(400);
      expect(forbiddenField.json()).toMatchObject({
        code: 'VALIDATION_FAILED',
      });
    }
    expect(households.updateHousehold).toHaveBeenCalledTimes(1);

    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('test').build(),
    );
    const schemas = document.components?.schemas as
      | Record<
          string,
          {
            properties?: Record<
              string,
              { type?: string; items?: { enum?: string[]; type?: string } }
            >;
          }
        >
      | undefined;
    const getSchema = JSON.stringify(
      document.paths['/api/v1/households/me']?.get?.responses?.['200']
        ?.content?.['application/json']?.schema,
    );
    expect(getSchema).toContain('HouseholdResponseDto');
    for (const route of [
      '/api/v1/households/me',
      '/api/v1/households/me/profile',
      '/api/v1/households/me/location',
      '/api/v1/households/me/preferences',
      '/api/v1/households/me/safety-profile',
    ]) {
      const patchSchema = JSON.stringify(
        document.paths[route]?.patch?.responses?.['200']?.content?.[
          'application/json'
        ]?.schema,
      );
      expect(patchSchema, route).toContain('HouseholdDto');
    }
    expect(schemas?.HouseholdResponseDto?.properties?.household).toBeTruthy();
    expect(schemas?.HouseholdResponseDto?.properties?.consents).toBeTruthy();
    expect(schemas?.HouseholdDto?.properties?.goals?.items?.enum).toEqual([
      ...HOUSEHOLD_GOALS,
    ]);
    expect(
      schemas?.HouseholdDto?.properties?.sensitiveGroups?.items?.enum,
    ).toEqual([...SENSITIVE_GROUPS]);
    expect(schemas?.UpdateHouseholdDto?.properties?.goals?.items?.enum).toEqual(
      [...HOUSEHOLD_GOALS],
    );
    expect(
      schemas?.UpdateHouseholdDto?.properties?.sensitiveGroups?.items?.enum,
    ).toEqual([...SENSITIVE_GROUPS]);
    await app.close();
  });
});
