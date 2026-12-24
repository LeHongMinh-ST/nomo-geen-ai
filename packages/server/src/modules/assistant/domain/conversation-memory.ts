import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import {
  householdGoalLabel,
  sensitiveGroupLabel,
} from '../../../shared/household/household-profile.js';
import { redactPii } from '../../../shared/safety/redact.js';
import type { SessionContext } from './follow-up.js';

export interface ConversationMemoryDraft {
  entityTypes?: string[];
  fields?: string[];
  pendingSlot?: string;
}

/**
 * Compact, server-built memory for one assistant turn. It is rebuilt from
 * stored records and the open draft so the planner always sees one consistent
 * view instead of copying facts out of earlier chat turns.
 */
export function buildConversationMemory(input: {
  snapshot: ContextSnapshot;
  session: SessionContext;
  draft?: ConversationMemoryDraft | null;
  householdName?: string;
}): string {
  const { snapshot, session, draft } = input;
  const lines: string[] = [];
  const household = snapshot.household;
  const householdFacts = [
    household.goals?.length
      ? `mục tiêu ${household.goals.map((goal) => householdGoalLabel(String(goal)).toLowerCase()).join(', ')}`
      : '',
    household.sensitiveGroups?.length
      ? `nhóm cần chú ý ${household.sensitiveGroups.map((group) => sensitiveGroupLabel(String(group)).toLowerCase()).join(', ')}`
      : '',
  ].filter(Boolean);
  if (householdFacts.length > 0) {
    lines.push(`- Hộ: ${householdFacts.join('; ')}.`);
  }

  const farm = snapshot.farm;
  if (farm) {
    const names = input.householdName ? [input.householdName] : [];
    const farmFacts = [
      farm.displayName ? `tên ${redactPii(farm.displayName, { names })}` : '',
      farm.areaM2 != null ? `diện tích ${farm.areaM2} m²` : '',
      farm.purpose
        ? `mục đích ${householdGoalLabel(farm.purpose).toLowerCase()}`
        : '',
      farm.soilType ? `đất ${farm.soilType}` : '',
      farm.waterSource ? `nguồn nước ${farm.waterSource}` : '',
      farm.expectedStartAt ? `dự kiến bắt đầu ${farm.expectedStartAt}` : '',
    ].filter(Boolean);
    if (farmFacts.length > 0) lines.push(`- Vườn: ${farmFacts.join('; ')}.`);
  }

  const activeUnits = snapshot.units.filter((unit) => unit.status === 'ACTIVE');
  const siteNames = new Map(snapshot.sites.map((site) => [site.id, site.name]));
  if (activeUnits.length > 0) {
    const unitLabels = activeUnits.slice(0, 8).map((unit) => {
      const site = siteNames.get(unit.siteId);
      return site ? `${unit.speciesLabel} - ${site}` : unit.speciesLabel;
    });
    lines.push(
      `- Đang trồng/nuôi: ${unitLabels.join(', ')}${activeUnits.length > 8 ? ` (+${activeUnits.length - 8})` : ''}.`,
    );
  }

  const tasks = snapshot.carePlan?.upcomingTasks ?? [];
  if (tasks.length > 0) {
    const next = tasks
      .slice(0, 3)
      .map((task) => `${task.title} (${task.dueDate})`)
      .join(', ');
    lines.push(`- Việc chăm sóc sắp tới: ${next}.`);
  }

  const diagnosis = session.diagnoses[0];
  if (diagnosis?.label) {
    lines.push(
      `- Ảnh gần nhất: ${diagnosis.label}${diagnosis.confidence != null ? ` (${Math.round(diagnosis.confidence * 100)}%)` : ''}.`,
    );
  }

  if (
    draft?.entityTypes?.length ||
    draft?.fields?.length ||
    draft?.pendingSlot
  ) {
    const draftFacts = [
      draft.entityTypes?.length ? `loại ${draft.entityTypes.join(', ')}` : '',
      draft.fields?.length ? `đã có ${draft.fields.join(', ')}` : '',
      draft.pendingSlot ? `đang hỏi ${draft.pendingSlot}` : '',
    ].filter(Boolean);
    lines.push(`- Bản nháp đang mở: ${draftFacts.join('; ')}.`);
  }

  return lines.join('\n') || '(chưa có dữ liệu hồ sơ)';
}
