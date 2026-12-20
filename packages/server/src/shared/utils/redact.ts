/**
 * Minimal PII redaction for operational logs/telemetry. Conversation history
 * keeps user content as required, but logs never receive raw phone/email/name
 * or sensitive household groups.
 */
export function redactPii(value: string): string {
  return value
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/(?:\+?84|0)\d{9}\b/g, '[phone]')
    .replace(/\b\d{9,12}\b/g, '[id]');
}

export function redactHouseholdForLog(input: {
  displayName?: string | null;
  provinceCode?: string | null;
  communeCode?: string | null;
  sensitiveGroups?: string[] | null;
}): Record<string, unknown> {
  return {
    hasDisplayName: Boolean(input.displayName?.trim()),
    location:
      input.provinceCode && input.communeCode
        ? `${input.communeCode}/${input.provinceCode}`
        : null,
    sensitiveGroupCount: Array.isArray(input.sensitiveGroups)
      ? input.sensitiveGroups.length
      : 0,
  };
}
