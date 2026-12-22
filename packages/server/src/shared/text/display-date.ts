/** Formats a YYYY-MM-DD business date for Vietnamese display: 22/12/2026. */
export function displayDate(value: string): string {
  return value.split('-').reverse().join('/');
}
