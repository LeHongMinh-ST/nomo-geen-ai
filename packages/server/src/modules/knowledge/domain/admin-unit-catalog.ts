import { readFileSync } from 'node:fs';
import type { ReferenceKind } from '@prisma/client';

export interface AdminUnitProvince {
  code: string;
  name: string;
  wards: Array<{ code: string; name: string }>;
}

interface LocationCoordinates {
  lat: number;
  lon: number;
}

interface LocationCoordinatesFile {
  provinces: Record<string, LocationCoordinates>;
  communes: Record<string, LocationCoordinates>;
}

export interface AdminUnitSeedEntry {
  kind: Extract<ReferenceKind, 'PROVINCE' | 'COMMUNE'>;
  code: string;
  name: string;
  parentCode?: string;
  aliases: string[];
  metadata?: Record<string, unknown>;
}

export interface AdminUnitSeed {
  provinces: number;
  communes: number;
  entries: AdminUnitSeedEntry[];
}

const UNIT_PREFIX = /^(Thành phố|Tỉnh|Phường|Xã|Thị trấn|Đặc khu)\s+/i;

export const LEGACY_ADMIN_UNIT_CODES = ['00001', '26734'] as const;

function provinceAliases(province: AdminUnitProvince): string[] {
  const aliases = [province.name.replace(UNIT_PREFIX, '').trim()];
  if (province.code === '79') aliases.push('TP.HCM', 'TPHCM');
  return [...new Set(aliases.filter(Boolean))];
}

function coordinateMetadata(
  code: string,
  coordinates: LocationCoordinates | undefined,
): Record<string, unknown> | undefined {
  if (!coordinates) return undefined;
  if (!Number.isFinite(coordinates.lat) || !Number.isFinite(coordinates.lon)) {
    throw new Error(`Tọa độ không hợp lệ cho đơn vị hành chính ${code}.`);
  }
  return { lat: coordinates.lat, lon: coordinates.lon };
}

let cachedAdminUnits: AdminUnitSeed | null = null;

/**
 * Canonical 2025 two-level administrative catalog shared by the application
 * fallback catalog and the Prisma master-data seed so both cannot drift apart.
 * Source: packages/server/prisma/seed-data/vn-admin-units.json (GSO codes,
 * 34 provinces, 3,321 wards/communes).
 */
export function buildAdminUnitReferenceEntries(): AdminUnitSeed {
  if (cachedAdminUnits) return cachedAdminUnits;
  const provinces = JSON.parse(
    readFileSync(
      new URL(
        '../../../../prisma/seed-data/vn-admin-units.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ) as AdminUnitProvince[];
  const coordinates = JSON.parse(
    readFileSync(
      new URL(
        '../../../../prisma/seed-data/vn-location-coordinates.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ) as LocationCoordinatesFile;
  const entries: AdminUnitSeedEntry[] = [];
  let communeCount = 0;
  for (const province of provinces) {
    const provinceCoordinates = coordinates.provinces[province.code];
    if (!provinceCoordinates) {
      throw new Error(
        `Thiếu tọa độ tỉnh/thành ${province.code} (${province.name}).`,
      );
    }
    entries.push({
      kind: 'PROVINCE',
      code: province.code,
      name: province.name,
      aliases: provinceAliases(province),
      metadata: coordinateMetadata(province.code, provinceCoordinates) ?? {},
    });
    for (const ward of province.wards) {
      communeCount += 1;
      const metadata = coordinateMetadata(
        ward.code,
        coordinates.communes[ward.code],
      );
      entries.push({
        kind: 'COMMUNE',
        code: ward.code,
        name: ward.name,
        parentCode: province.code,
        aliases: [ward.name.replace(UNIT_PREFIX, '').trim()].filter(Boolean),
        ...(metadata ? { metadata } : {}),
      });
    }
  }
  cachedAdminUnits = {
    provinces: provinces.length,
    communes: communeCount,
    entries,
  };
  return cachedAdminUnits;
}
