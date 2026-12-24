/** Bank transfer code: NOMO + last 8 hex chars of the household id, uppercase. */
export function transferContentOf(householdId: string): string {
  const hex = householdId.replace(/-/g, '').toUpperCase();
  return `NOMO${hex.slice(-8)}`;
}
