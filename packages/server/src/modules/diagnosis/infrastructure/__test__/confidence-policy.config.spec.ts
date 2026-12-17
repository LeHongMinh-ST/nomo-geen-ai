import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIDENCE_POLICY } from '../../domain/diagnosis.js';
import {
  ConfidencePolicyConfigService,
  loadConfidencePolicy,
  parseConfidencePolicy,
} from '../confidence-policy.config.js';

describe('ConfidencePolicy versioned config', () => {
  it('uses versioned default thresholds when env is absent', () => {
    const service = new ConfidencePolicyConfigService(new ConfigService({}));
    expect(service.policy).toEqual(DEFAULT_CONFIDENCE_POLICY);
    expect(service.policy).toEqual({
      version: 'confidence.mvp1.1',
      high: 0.75,
      medium: 0.45,
    });
  });

  it('loads custom thresholds and version from CONFIDENCE_POLICY_JSON', () => {
    const policy = loadConfidencePolicy(
      new ConfigService({
        CONFIDENCE_POLICY_JSON: JSON.stringify({
          version: 'confidence.mvp1.2',
          high: 0.8,
          medium: 0.5,
        }),
      }),
    );
    expect(policy).toEqual({
      version: 'confidence.mvp1.2',
      high: 0.8,
      medium: 0.5,
    });
  });

  it('rejects invalid policy thresholds/version at config load', () => {
    expect(() =>
      parseConfidencePolicy({ version: '', high: 0.8, medium: 0.5 }),
    ).toThrow(/CONFIDENCE_POLICY_JSON/);
    expect(() =>
      parseConfidencePolicy({ version: 'v1', high: 0.4, medium: 0.5 }),
    ).toThrow(/high phải lớn hơn medium/);
    expect(() =>
      parseConfidencePolicy({ version: 'v1', high: 1.2, medium: 0.5 }),
    ).toThrow(/CONFIDENCE_POLICY_JSON/);
    expect(() =>
      loadConfidencePolicy(
        new ConfigService({ CONFIDENCE_POLICY_JSON: '{broken json' }),
      ),
    ).toThrow(/CONFIDENCE_POLICY_JSON/);
  });
});
