export const CONTEXT_LIMITS = {
  maxSites: 20,
  maxUnits: 20,
  maxEventsPerUnit: 5,
  maxEventsTotal: 20,
  eventWindowDays: 30,
  maxWeatherAlerts: 5,
  maxChars: 12_000,
  maxEstimatedTokens: 3_000,
  charsPerToken: 4,
} as const;

export interface ContextRef {
  type:
    | 'HOUSEHOLD'
    | 'FARM'
    | 'SITE'
    | 'PRODUCTION_UNIT'
    | 'EVENT_LOG'
    | 'CARE_PLAN'
    | 'CARE_TASK'
    | 'WEATHER_SNAPSHOT'
    | 'WEATHER_ALERT'
    | 'SAFETY_WINDOW'
    | 'SAFETY_CHECK';
  id: string;
  version?: string | number;
}

export interface ContextFarm {
  id: string;
  displayName: string;
  type: string;
  status: string;
  isDefault: boolean;
  provinceCode: string | null;
  communeCode: string | null;
  areaM2?: number | null;
  purpose?: string | null;
  soilType?: string | null;
  soilNotes?: string | null;
  baselineInputNote?: string | null;
  expectedStartAt?: string | null;
  waterSource?: string | null;
  profileVersion?: number | null;
}

export interface ContextSite {
  id: string;
  farmId: string;
  name: string;
  type: string;
  areaM2: number | null;
  status: string;
}

export interface ContextUnit {
  id: string;
  siteId: string;
  speciesId: string | null;
  speciesLabel: string;
  catalogStatus: string;
  variety: string | null;
  startDate: string;
  status: string;
  areaM2?: number | null;
  plantCount?: number | null;
  stockCount?: number | null;
}

export interface ContextEvent {
  id: string;
  unitId: string | null;
  siteId: string | null;
  eventType: string;
  occurredAt: string;
  timePrecision: string;
  source: string;
  note?: string;
}

export interface CarePlanContext {
  available: boolean;
  reason?: string;
  policyVersion: string;
  activePlan: {
    id: string;
    unitId: string;
    templateId?: string | null;
    templateVersion?: number | null;
    startDate?: string | null;
    status: string;
  } | null;
  upcomingTasks: Array<{
    id: string;
    planId: string;
    unitId?: string | null;
    title: string;
    taskType?: string | null;
    dueDate: string;
    dueTime?: string | null;
    status: string;
    safetyRequired?: boolean;
  }>;
}

export interface SafetyContextSnapshot {
  available: boolean;
  reason?: string;
  policyVersion: string;
  windows: Array<{
    id: string;
    unitId: string | null;
    outputType?: string | null;
    productKey?: string | null;
    safeFrom: string;
    status: string;
  }>;
  latestCheck: {
    id: string;
    checkType: string;
    verdict: string;
    dataCompleteness: string;
    reasonCodes: string[];
    createdAt: string;
  } | null;
}

export interface ContextWeatherAlert {
  id: string;
  type: string;
  severity: string;
  title: string;
  validUntil: string;
}

export interface ContextWeatherImpact {
  code: string;
  severity: string;
  signal: string;
  unitId: string | null;
  description: string;
  recommendation: string;
  action: string;
  policyVersion: string;
}

export interface ContextWeather {
  available: boolean;
  reason?: string;
  snapshotId?: string;
  observedAt?: string;
  validFrom?: string;
  validUntil?: string;
  current?: Record<string, unknown>;
  source?: string;
  alerts: ContextWeatherAlert[];
  impactPolicyVersion?: string;
  affectedUnitIds?: string[];
  impacts?: ContextWeatherImpact[];
}

export interface ContextSnapshot {
  version: string;
  builtAt: string;
  household: {
    householdId: string;
    displayName?: string;
    provinceCode: string;
    communeCode: string;
    goals: string[];
    sensitiveGroups: string[];
  };
  farm: ContextFarm | null;
  sites: ContextSite[];
  units: ContextUnit[];
  events: ContextEvent[];
  carePlan: CarePlanContext;
  weather: ContextWeather;
  safety: SafetyContextSnapshot;
  refs: ContextRef[];
  limits: {
    maxSites: number;
    maxUnits: number;
    maxEventsPerUnit: number;
    maxEventsTotal: number;
    eventWindowDays: number;
    maxWeatherAlerts: number;
    maxChars: number;
    maxEstimatedTokens: number;
    truncated: boolean;
  };
  size: {
    chars: number;
    estimatedTokens: number;
    truncated: boolean;
  };
}
