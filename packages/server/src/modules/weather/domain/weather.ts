import type {
  WeatherAlertStatus,
  WeatherAlertType,
  WeatherSeverity,
} from '@prisma/client';
import { badRequest } from '../../../shared/errors/domain-error.js';

export interface WeatherSnapshotInput {
  provinceCode: string;
  communeCode: string;
  latitude?: number;
  longitude?: number;
  observedAt: Date;
  validFrom: Date;
  validUntil: Date;
  current: Record<string, unknown>;
  hourly?: unknown[];
  daily?: unknown[];
  source: string;
  fetchedAt?: Date;
}

export interface WeatherCoordinates {
  latitude: number;
  longitude: number;
}

/**
 * Coordinates for a weather lookup are rounded to two decimals (about 1 km),
 * the privacy boundary used across the app.
 */
export function normalizeWeatherCoordinates(
  latitude: number | undefined,
  longitude: number | undefined,
): WeatherCoordinates | null {
  if (latitude === undefined && longitude === undefined) return null;
  if (latitude === undefined || longitude === undefined) {
    throw badRequest('INVALID_LOCATION', 'Cần gửi đủ latitude và longitude.');
  }
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw badRequest('INVALID_LOCATION', 'Tọa độ không hợp lệ.');
  }
  return {
    latitude: Math.round(latitude * 100) / 100,
    longitude: Math.round(longitude * 100) / 100,
  };
}

export interface WeatherAlertInput {
  provinceCodes?: string[];
  communeCodes?: string[];
  type?: WeatherAlertType | string;
  severity?: WeatherSeverity | string;
  title: string;
  message: string;
  validFrom: Date;
  validTo: Date;
  source: string;
  externalAlertId?: string;
}

export interface NormalizedAlert {
  provinceCodes: string[];
  communeCodes: string[];
  type: WeatherAlertType;
  severity: WeatherSeverity;
  title: string;
  message: string;
  validFrom: Date;
  validTo: Date;
  source: string;
  externalAlertId: string;
  status: WeatherAlertStatus;
}

const ALERT_TYPES = new Set<string>([
  'HEAVY_RAIN',
  'HEAT',
  'COLD',
  'STORM',
  'OTHER',
]);
const SEVERITIES = new Set<string>(['INFO', 'WATCH', 'WARNING', 'SEVERE']);

export function assertSnapshotFresh(
  snapshot: { validUntil: Date; fetchedAt: Date },
  now = new Date(),
): boolean {
  return snapshot.validUntil.getTime() > now.getTime();
}

export function assertSnapshotInput(input: WeatherSnapshotInput): void {
  if (!input.provinceCode.trim() || !input.communeCode.trim()) {
    throw badRequest('INVALID_LOCATION', 'Thiếu mã tỉnh/xã.');
  }
  if (input.validFrom.getTime() >= input.validUntil.getTime()) {
    throw badRequest(
      'INVALID_WEATHER_WINDOW',
      'validFrom phải nhỏ hơn validUntil.',
    );
  }
  if (input.validUntil.getTime() <= (input.fetchedAt ?? new Date()).getTime()) {
    throw badRequest(
      'WEATHER_SNAPSHOT_EXPIRED',
      'Snapshot thời tiết đã hết hiệu lực.',
    );
  }
}

export function normalizeAlert(input: WeatherAlertInput): NormalizedAlert {
  if (!input.title.trim() || !input.message.trim()) {
    throw badRequest(
      'INVALID_WEATHER_ALERT',
      'Cảnh báo thời tiết cần tiêu đề và nội dung.',
    );
  }
  if (input.validFrom.getTime() >= input.validTo.getTime()) {
    throw badRequest(
      'INVALID_ALERT_WINDOW',
      'Thời gian cảnh báo không hợp lệ.',
    );
  }
  const type =
    typeof input.type === 'string' && ALERT_TYPES.has(input.type)
      ? (input.type as WeatherAlertType)
      : 'OTHER';
  const severity =
    typeof input.severity === 'string' && SEVERITIES.has(input.severity)
      ? (input.severity as WeatherSeverity)
      : 'INFO';
  const externalAlertId =
    input.externalAlertId?.trim() || `${type}:${input.validFrom.toISOString()}`;
  return {
    provinceCodes: normalizeCodes(input.provinceCodes),
    communeCodes: normalizeCodes(input.communeCodes),
    type,
    severity,
    title: input.title.trim(),
    message: input.message.trim(),
    validFrom: input.validFrom,
    validTo: input.validTo,
    source: input.source,
    externalAlertId,
    status: 'ACTIVE',
  };
}

export function alertAppliesToLocation(
  alert: { provinceCodes: unknown; communeCodes: unknown },
  provinceCode: string,
  communeCode: string,
): boolean {
  const provinces = normalizeCodes(alert.provinceCodes);
  const provinceMatches =
    provinces.length === 0 || provinces.includes(provinceCode.toUpperCase());
  const communes = normalizeCodes(alert.communeCodes);
  if (communes.length > 0) {
    return provinceMatches && communes.includes(communeCode.toUpperCase());
  }
  return provinceMatches;
}

function normalizeCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.toUpperCase());
}
