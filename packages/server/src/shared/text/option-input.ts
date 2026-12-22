export function stripOptionPrefix(value: string): string {
  let normalized = value.trim();
  if (/^option:/i.test(normalized)) {
    normalized = normalized.slice('option:'.length).trim();
  }
  return normalized;
}

export function resolveChipInput(
  value: unknown,
  label: string | undefined,
  previousOptions: Array<{ value: string; label: string }>,
): { slot?: string; value: unknown; label?: string } {
  if (typeof value !== 'string') {
    return { value, label };
  }
  const raw = stripOptionPrefix(value);
  if (/^\d+$/.test(raw)) {
    const option = previousOptions[Number(raw)];
    if (option) {
      return { value: option.value, label: option.label };
    }
  }
  const optionMatch = previousOptions.find(
    (option) => option.value === raw || option.label === raw,
  );
  if (optionMatch) {
    return { value: optionMatch.value, label: optionMatch.label };
  }
  const prefix = /^([a-zA-Z][a-zA-Z0-9_]*):(.*)$/.exec(raw);
  if (prefix?.[1] && prefix[2] !== undefined) {
    return { slot: prefix[1], value: prefix[2].trim(), label };
  }
  return { value: raw, label };
}
