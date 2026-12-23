import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { redactPii } from '../../../shared/safety/redact.js';

/**
 * Allow-list of fields sent to `assistant.answer`. Anything new added to
 * ContextSnapshot is excluded until deliberately listed here.
 */
export function modelContext(
  snapshot: ContextSnapshot | undefined,
): Record<string, unknown> {
  if (!snapshot) return {};
  const sites = snapshot.sites ?? [];
  const units = snapshot.units ?? [];
  const events = snapshot.events ?? [];
  const alerts = snapshot.weather?.alerts ?? [];
  const siteNames = new Map(sites.map((site) => [site.id, site.name]));
  const unitNames = new Map(
    units.map((unit) => [
      unit.id,
      siteNames.has(unit.siteId)
        ? `${unit.speciesLabel} - ${siteNames.get(unit.siteId)}`
        : unit.speciesLabel,
    ]),
  );
  return {
    ...(snapshot.farm
      ? {
          farm: {
            areaM2: snapshot.farm.areaM2 ?? null,
            purpose: snapshot.farm.purpose ?? null,
            soilType: snapshot.farm.soilType ?? null,
            soilNotes: snapshot.farm.soilNotes ?? null,
            baselineInputNote: snapshot.farm.baselineInputNote ?? null,
            expectedStartAt: snapshot.farm.expectedStartAt ?? null,
            waterSource: snapshot.farm.waterSource ?? null,
          },
        }
      : {}),
    sites: sites.map((site) => ({
      name: site.name,
      type: site.type,
      areaM2: site.areaM2,
      status: site.status,
    })),
    units: units.map((unit) => ({
      name: unit.speciesLabel,
      siteName: siteNames.get(unit.siteId) ?? null,
      startDate: unit.startDate,
      status: unit.status,
      areaM2: unit.areaM2 ?? null,
      plantCount: unit.plantCount ?? null,
    })),
    events: events.map((event) => ({
      eventType: event.eventType,
      occurredAt: event.occurredAt,
      timePrecision: event.timePrecision,
      unitName: event.unitId ? (unitNames.get(event.unitId) ?? null) : null,
      siteName: event.siteId ? (siteNames.get(event.siteId) ?? null) : null,
    })),
    upcomingTasks: (snapshot.carePlan?.upcomingTasks ?? []).map((task) => ({
      title: task.title,
      taskType: task.taskType ?? null,
      dueDate: task.dueDate,
      dueTime: task.dueTime ?? null,
      status: task.status,
      unitName: task.unitId ? (unitNames.get(task.unitId) ?? null) : null,
    })),
    weather: {
      available: snapshot.weather?.available ?? false,
      observedAt: snapshot.weather?.observedAt ?? null,
      validUntil: snapshot.weather?.validUntil ?? null,
      alerts: alerts.map((alert) => ({
        type: alert.type,
        severity: alert.severity,
        title: redactPii(alert.title),
        validUntil: alert.validUntil,
      })),
      impacts: (snapshot.weather?.impacts ?? []).map((impact) => ({
        code: impact.code,
        severity: impact.severity,
        description: impact.description,
        unitName: impact.unitId ? (unitNames.get(impact.unitId) ?? null) : null,
      })),
    },
  };
}
