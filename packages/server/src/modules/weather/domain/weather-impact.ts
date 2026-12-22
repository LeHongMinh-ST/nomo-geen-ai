import type { WeatherAlertType, WeatherSeverity } from '@prisma/client';
import {
  addDaysToDateString,
  toVietnamDateString,
} from '../../../shared/time/vietnam-time.js';

export const WEATHER_IMPACT_POLICY_VERSION = 'weather-impact.v1';

/**
 * Deterministic thresholds shared with existing weather/care data:
 * - heavy rain matches care-planning `HEAVY_RAIN_MM` (20 mm)
 * - cold matches the PWA cold-forecast cut-off (18°C)
 * - heat / storm fall back to fixed agronomic watch thresholds
 */
export const HEAVY_RAIN_MM = 20;
export const HEAT_TEMPERATURE_C = 35;
export const COLD_TEMPERATURE_C = 18;
export const STORM_WIND_KMH = 50;

const SEVERITY_RANK: Record<WeatherSeverity, number> = {
  INFO: 0,
  WATCH: 1,
  WARNING: 2,
  SEVERE: 3,
};
const SIGNAL_ORDER: Array<Exclude<WeatherAlertType, 'OTHER'>> = [
  'HEAVY_RAIN',
  'HEAT',
  'COLD',
  'STORM',
];
const SIGNAL_TYPES: Record<string, true> = {
  HEAVY_RAIN: true,
  HEAT: true,
  COLD: true,
  STORM: true,
};

export type WeatherImpactAction =
  | 'POSTPONE_OUTDOOR'
  | 'CHECK_DRAINAGE'
  | 'COVER_PLANTS'
  | 'SHADE_PLANTS'
  | 'PROTECT_PLANTS'
  | 'PROTECT_ANIMALS'
  | 'PROTECT_AQUA';

export type WeatherImpactLifecycle = 'SEEDLING' | 'ESTABLISHED' | 'UNKNOWN';

export type WeatherImpactSignalType = Exclude<WeatherAlertType, 'OTHER'>;

export interface WeatherImpactSnapshotInput {
  current?: unknown;
  daily?: unknown;
}

export interface WeatherImpactAlertInput {
  id?: string;
  type: string;
  severity: string;
  validFrom?: Date | string | null;
  validTo?: Date | string | null;
}

export interface WeatherImpactUnitInput {
  id: string;
  domain?: string | null;
  speciesId?: string | null;
  speciesLabel?: string | null;
  status?: string | null;
  startDate?: Date | string | null;
}

export interface EvaluateWeatherImpactInput {
  now: Date;
  snapshot?: WeatherImpactSnapshotInput | null;
  alerts?: WeatherImpactAlertInput[];
  units?: WeatherImpactUnitInput[];
}

export interface WeatherImpact {
  code: string;
  severity: WeatherSeverity;
  signal: WeatherImpactSignalType;
  description: string;
  recommendation: string;
  action: WeatherImpactAction;
  policyVersion: string;
  unitId: string | null;
  domain?: string | null;
  speciesId?: string | null;
  speciesLabel?: string | null;
  lifecycle?: WeatherImpactLifecycle;
  missingData?: string[];
}

export interface WeatherImpactMissingData {
  unitId: string;
  fields: string[];
}

export interface WeatherImpactResult {
  policyVersion: string;
  affectedUnitIds: string[];
  impacts: WeatherImpact[];
  missingData: WeatherImpactMissingData[];
}

interface SignalCopy {
  description: string;
  recommendation: string;
  action: WeatherImpactAction;
}

const GENERIC_COPY: Record<WeatherImpactSignalType, SignalCopy> = {
  HEAVY_RAIN: {
    description: 'Mưa lớn có thể gây ngập úng cục bộ và dập cây non.',
    recommendation:
      'Kiểm tra rãnh thoát nước, che chắn vật nuôi/cây trồng và lùi hoạt động ngoài trời.',
    action: 'POSTPONE_OUTDOOR',
  },
  HEAT: {
    description: 'Nắng gắt, nhiệt độ cao có thể gây sốc nhiệt cho cây/con.',
    recommendation:
      'Lùi hoạt động ngoài trời vào sáng sớm hoặc chiều muộn; che nắng và bảo đảm nước uống.',
    action: 'POSTPONE_OUTDOOR',
  },
  COLD: {
    description:
      'Rét đậm có thể ảnh hưởng sinh trưởng cây trồng và sức khỏe vật nuôi.',
    recommendation:
      'Che giữ ấm, tránh tưới lạnh buổi sáng và lùi hoạt động ngoài trời.',
    action: 'POSTPONE_OUTDOOR',
  },
  STORM: {
    description:
      'Bão, gió mạnh có thể làm hư mái che, gãy cây và nguy hiểm ngoài trời.',
    recommendation:
      'Gia cố mái che, cố định vật dụng và hoãn hoạt động ngoài trời.',
    action: 'POSTPONE_OUTDOOR',
  },
};

type CropGroup = 'LEAFY' | 'FRUITING' | 'GENERIC';

const SPECIES_GROUPS: Record<string, CropGroup> = {
  CROP_CABBAGE_SWEET: 'LEAFY',
  CROP_MUSTARD_GREEN: 'LEAFY',
  CROP_WATER_SPINACH: 'LEAFY',
  CROP_GENERIC_LEAFY: 'LEAFY',
  CROP_TOMATO: 'FRUITING',
  CROP_CUCUMBER: 'FRUITING',
  CROP_CHILI: 'FRUITING',
};

const CROP_COPY: Record<
  WeatherImpactSignalType,
  Record<CropGroup, SignalCopy>
> = {
  HEAVY_RAIN: {
    LEAFY: {
      description: 'Mưa lớn dễ làm dập lá rau ăn lá và ngập luống.',
      recommendation:
        'Che phủ luống, kiểm tra thoát nước và tạm hoãn tưới/bón phân.',
      action: 'COVER_PLANTS',
    },
    FRUITING: {
      description: 'Mưa lớn dễ gây ngập rễ, nứt quả và bệnh nấm.',
      recommendation: 'Kiểm tra thoát nước, che gốc và tạm hoãn tưới/bón phân.',
      action: 'CHECK_DRAINAGE',
    },
    GENERIC: {
      description: 'Mưa lớn có thể gây ngập úng và tổn thương cây trồng.',
      recommendation: 'Kiểm tra thoát nước vườn và tạm hoãn tưới/bón phân.',
      action: 'CHECK_DRAINAGE',
    },
  },
  HEAT: {
    LEAFY: {
      description: 'Nắng gắt làm rau ăn lá héo, cháy mép lá.',
      recommendation:
        'Che nắng, tưới sáng sớm hoặc chiều muộn; tạm hoãn bón phân giữa trưa.',
      action: 'SHADE_PLANTS',
    },
    FRUITING: {
      description: 'Nắng gắt dễ làm rụng hoa/quả non và sốc nhiệt.',
      recommendation:
        'Che nắng, tưới sáng sớm hoặc chiều muộn; hạn chế hoạt động ngoài trời giữa trưa.',
      action: 'SHADE_PLANTS',
    },
    GENERIC: {
      description: 'Nắng gắt, nhiệt độ cao có thể làm cây héo và sốc nhiệt.',
      recommendation:
        'Che nắng, tưới sáng sớm hoặc chiều muộn và tạm hoãn bón phân giữa trưa.',
      action: 'SHADE_PLANTS',
    },
  },
  COLD: {
    LEAFY: {
      description: 'Rét làm rau ăn lá chậm lớn, dễ héo úa.',
      recommendation:
        'Che phủ ấm cho luống, tưới vào sáng muộn và tạm hoãn bón phân.',
      action: 'COVER_PLANTS',
    },
    FRUITING: {
      description: 'Rét làm cây ăn quả chậm phát triển, rụng hoa/quả non.',
      recommendation: 'Che ấm gốc, phủ rơm và hạn chế tưới nước lạnh.',
      action: 'PROTECT_PLANTS',
    },
    GENERIC: {
      description: 'Rét đậm có thể làm cây trồng chậm lớn, héo úa.',
      recommendation:
        'Che giữ ấm gốc, tưới vào sáng muộn và tạm hoãn bón phân.',
      action: 'COVER_PLANTS',
    },
  },
  STORM: {
    LEAFY: {
      description: 'Gió bão có thể dập nát rau ăn lá.',
      recommendation:
        'Gia cố giàn che, che chắn luống và thu hoạch sớm rau đến kỳ.',
      action: 'PROTECT_PLANTS',
    },
    FRUITING: {
      description: 'Gió mạnh dễ làm gãy cành, đổ giàn dây leo.',
      recommendation: 'Gia cố giàn, buộc cành và chằng chống cây.',
      action: 'PROTECT_PLANTS',
    },
    GENERIC: {
      description: 'Bão, gió mạnh có thể gãy cành và hư hại vườn cây.',
      recommendation:
        'Gia cố giàn che, chằng chống cây và thu hoạch sớm sản phẩm đến kỳ.',
      action: 'PROTECT_PLANTS',
    },
  },
};

const LIVESTOCK_COPY: Record<WeatherImpactSignalType, SignalCopy> = {
  HEAVY_RAIN: {
    description: 'Mưa lớn làm chuồng trại ẩm ướt, vật nuôi dễ nhiễm bệnh.',
    recommendation:
      'Che mưa, giữ khô nền chuồng, bảo đảm nước sạch và lùi hoạt động ngoài trời.',
    action: 'PROTECT_ANIMALS',
  },
  HEAT: {
    description: 'Nắng nóng gây stress nhiệt cho vật nuôi.',
    recommendation:
      'Che mát, tăng nước uống và chăn thả vào sáng sớm hoặc chiều muộn.',
    action: 'PROTECT_ANIMALS',
  },
  COLD: {
    description: 'Rét làm vật nuôi yếu, dễ mắc bệnh hô hấp.',
    recommendation: 'Che gió, thêm đệm ấm và giữ chuồng khô ráo.',
    action: 'PROTECT_ANIMALS',
  },
  STORM: {
    description: 'Bão có thể làm hư chuồng và gây hoảng loạn cho vật nuôi.',
    recommendation:
      'Gia cố chuồng, đưa vật nuôi vào nơi trú an toàn và dự trữ thức ăn/nước.',
    action: 'PROTECT_ANIMALS',
  },
};

const AQUA_COPY: Record<WeatherImpactSignalType, SignalCopy> = {
  HEAVY_RAIN: {
    description: 'Mưa lớn tràn bờ, pha loãng nước ao và thay đổi nhiệt độ.',
    recommendation: 'Kiểm tra bờ ao, mức nước và độ pH; hạn chế cho ăn.',
    action: 'PROTECT_AQUA',
  },
  HEAT: {
    description: 'Nắng nóng làm nước ao ấm và thiếu oxy.',
    recommendation: 'Tăng sục khí, che nắng một phần và giảm cho ăn.',
    action: 'PROTECT_AQUA',
  },
  COLD: {
    description: 'Rét làm thủy sản ăn kém, dễ bệnh.',
    recommendation: 'Giữ mức nước sâu, che chắn gió và hạn chế đánh bắt.',
    action: 'PROTECT_AQUA',
  },
  STORM: {
    description: 'Bão có thể tràn bờ và gây thất thoát thủy sản.',
    recommendation:
      'Gia cố bờ, hạ mức nước an toàn và chuẩn bị nguồn điện/sục khí.',
    action: 'PROTECT_AQUA',
  },
};

/**
 * Deterministic, versioned weather impact policy (no LLM).
 * Signals come from active alerts (type + severity) and snapshot thresholds
 * evaluated against Vietnam business dates for daily forecast rows.
 */
export function evaluateWeatherImpact(
  input: EvaluateWeatherImpactInput,
): WeatherImpactResult {
  const signals = detectSignals(input);
  const activeUnits = dedupeActiveUnits(input.units ?? []);
  if (signals.length === 0) {
    return {
      policyVersion: WEATHER_IMPACT_POLICY_VERSION,
      affectedUnitIds: [],
      impacts: [],
      missingData: [],
    };
  }

  const impacts: WeatherImpact[] = [];
  const missingByUnit = new Map<string, Set<string>>();

  for (const signal of signals) {
    impacts.push({
      code: `${signal.type}.GENERIC`,
      severity: signal.severity,
      signal: signal.type,
      ...GENERIC_COPY[signal.type],
      policyVersion: WEATHER_IMPACT_POLICY_VERSION,
      unitId: null,
    });
    for (const unit of activeUnits) {
      const missing: string[] = [];
      const domain = unit.domain?.trim().toUpperCase() ?? '';
      if (domain !== 'CROP' && domain !== 'LIVESTOCK' && domain !== 'AQUA') {
        missing.push('domain');
      }
      if (!unit.speciesId?.trim()) missing.push('speciesId');
      if (missing.length > 0) {
        const current = missingByUnit.get(unit.id) ?? new Set<string>();
        for (const field of missing) current.add(field);
        missingByUnit.set(unit.id, current);
      }
      const unitImpact = buildUnitImpact(signal, unit, domain, input.now);
      if (unitImpact) {
        impacts.push({
          ...unitImpact,
          ...(missing.length > 0 ? { missingData: missing } : {}),
        });
      }
    }
  }

  const missingData: WeatherImpactMissingData[] = [...missingByUnit.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([unitId, fields]) => ({
      unitId,
      fields: [...fields].sort(),
    }));

  return {
    policyVersion: WEATHER_IMPACT_POLICY_VERSION,
    affectedUnitIds: activeUnits.map((unit) => unit.id),
    impacts,
    missingData,
  };
}

interface DetectedSignal {
  type: WeatherImpactSignalType;
  severity: WeatherSeverity;
}

function detectSignals(input: EvaluateWeatherImpactInput): DetectedSignal[] {
  const maxByType = new Map<WeatherImpactSignalType, WeatherSeverity>();
  const record = (type: WeatherImpactSignalType, severity: WeatherSeverity) => {
    const current = maxByType.get(type);
    if (!current || SEVERITY_RANK[severity] > SEVERITY_RANK[current]) {
      maxByType.set(type, severity);
    }
  };

  for (const alert of input.alerts ?? []) {
    const type = alert.type?.trim().toUpperCase() ?? '';
    if (!SIGNAL_TYPES[type]) continue;
    if (!isActiveAlert(alert, input.now)) continue;
    const severity = parseSeverity(alert.severity) ?? 'INFO';
    record(type as WeatherImpactSignalType, severity);
  }

  const current = asRecord(input.snapshot?.current);
  const temperature = numberValue(current.temperature_2m);
  const precipitation = numberValue(current.precipitation);
  const wind = numberValue(current.wind_speed_10m);

  const today = toVietnamDateString(input.now);
  const tomorrow = addDaysToDateString(today, 1);
  let maxDailyPrecipitation: number | null = null;
  let maxDailyTemperature: number | null = null;
  let minDailyTemperature: number | null = null;
  if (Array.isArray(input.snapshot?.daily)) {
    for (const row of input.snapshot.daily) {
      const item = asRecord(row);
      const date = typeof item.time === 'string' ? item.time.slice(0, 10) : '';
      if (date !== today && date !== tomorrow) continue;
      maxDailyPrecipitation = maxOf(
        maxDailyPrecipitation,
        numberValue(item.precipitation_sum),
      );
      maxDailyTemperature = maxOf(
        maxDailyTemperature,
        numberValue(item.temperature_2m_max),
      );
      minDailyTemperature = minOf(
        minDailyTemperature,
        numberValue(item.temperature_2m_min),
      );
    }
  }

  if (
    (precipitation !== null && precipitation >= HEAVY_RAIN_MM) ||
    (maxDailyPrecipitation !== null && maxDailyPrecipitation >= HEAVY_RAIN_MM)
  ) {
    record('HEAVY_RAIN', 'WARNING');
  }
  if (
    (temperature !== null && temperature >= HEAT_TEMPERATURE_C) ||
    (maxDailyTemperature !== null && maxDailyTemperature >= HEAT_TEMPERATURE_C)
  ) {
    record('HEAT', 'WARNING');
  }
  if (
    (temperature !== null && temperature <= COLD_TEMPERATURE_C) ||
    (minDailyTemperature !== null && minDailyTemperature <= COLD_TEMPERATURE_C)
  ) {
    record('COLD', 'WATCH');
  }
  if (wind !== null && wind >= STORM_WIND_KMH) {
    record('STORM', 'WARNING');
  }

  return SIGNAL_ORDER.filter((type) => maxByType.has(type)).map((type) => ({
    type,
    severity: maxByType.get(type) as WeatherSeverity,
  }));
}

function buildUnitImpact(
  signal: DetectedSignal,
  unit: WeatherImpactUnitInput,
  domain: string,
  now: Date,
): WeatherImpact | null {
  const lifecycle = lifecycleFor(unit.startDate, now);
  const lifecycleSuffix =
    lifecycle === 'SEEDLING' ? ' Cây/con non cần được che chắn kỹ hơn.' : '';
  const base = {
    severity: signal.severity,
    signal: signal.type,
    policyVersion: WEATHER_IMPACT_POLICY_VERSION,
    unitId: unit.id,
    ...(unit.domain ? { domain: unit.domain } : {}),
    ...(unit.speciesId ? { speciesId: unit.speciesId } : {}),
    ...(unit.speciesLabel ? { speciesLabel: unit.speciesLabel } : {}),
    lifecycle,
  };
  if (domain === 'CROP') {
    const group = cropGroup(unit.speciesId);
    const copy = CROP_COPY[signal.type][group];
    return {
      code: `${signal.type}.CROP.${group}`,
      description: `${copy.description}${lifecycleSuffix}`,
      recommendation: copy.recommendation,
      action: copy.action,
      ...base,
    };
  }
  if (domain === 'LIVESTOCK') {
    const copy = LIVESTOCK_COPY[signal.type];
    return {
      code: `${signal.type}.LIVESTOCK`,
      description: `${copy.description}${lifecycleSuffix}`,
      recommendation: copy.recommendation,
      action: copy.action,
      ...base,
    };
  }
  if (domain === 'AQUA') {
    const copy = AQUA_COPY[signal.type];
    return {
      code: `${signal.type}.AQUA`,
      description: `${copy.description}${lifecycleSuffix}`,
      recommendation: copy.recommendation,
      action: copy.action,
      ...base,
    };
  }
  return null;
}

function cropGroup(speciesId: string | null | undefined): CropGroup {
  const normalized = speciesId?.trim().toUpperCase() ?? '';
  if (!normalized) return 'GENERIC';
  return SPECIES_GROUPS[normalized] ?? 'GENERIC';
}

function lifecycleFor(
  startDate: Date | string | null | undefined,
  now: Date,
): WeatherImpactLifecycle {
  if (!startDate) return 'UNKNOWN';
  const date = startDate instanceof Date ? startDate : new Date(startDate);
  if (Number.isNaN(date.getTime())) return 'UNKNOWN';
  const startDay = Date.parse(`${toVietnamDateString(date)}T00:00:00.000Z`);
  const today = Date.parse(`${toVietnamDateString(now)}T00:00:00.000Z`);
  const days = Math.floor((today - startDay) / 86_400_000);
  if (days < 0) return 'UNKNOWN';
  return days <= 14 ? 'SEEDLING' : 'ESTABLISHED';
}

function dedupeActiveUnits(
  units: WeatherImpactUnitInput[],
): WeatherImpactUnitInput[] {
  const byId = new Map<string, WeatherImpactUnitInput>();
  for (const unit of units) {
    if (unit.status !== 'ACTIVE') continue;
    if (!byId.has(unit.id)) byId.set(unit.id, unit);
  }
  return [...byId.values()].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
}

function isActiveAlert(alert: WeatherImpactAlertInput, now: Date): boolean {
  const nowMs = now.getTime();
  if (alert.validFrom) {
    const from = toDate(alert.validFrom);
    if (from && from.getTime() > nowMs) return false;
  }
  if (alert.validTo) {
    const to = toDate(alert.validTo);
    if (to && to.getTime() <= nowMs) return false;
  }
  return true;
}

function toDate(value: Date | string): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseSeverity(value: unknown): WeatherSeverity | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return normalized in SEVERITY_RANK ? (normalized as WeatherSeverity) : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function numberValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function maxOf(current: number | null, next: number | null): number | null {
  if (next === null) return current;
  if (current === null) return next;
  return Math.max(current, next);
}

function minOf(current: number | null, next: number | null): number | null {
  if (next === null) return current;
  if (current === null) return next;
  return Math.min(current, next);
}
