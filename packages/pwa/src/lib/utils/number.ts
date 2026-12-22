/**
 * Parse a number typed the Vietnamese way: "." groups thousands, "," is the
 * decimal mark ("1.000" = 1000, "1.500,5" = 1500.5). A single "." that does not
 * group three digits is still read as a decimal point ("12.5"), and "1,000" is
 * read as one thousand. Returns NaN when the text is not a number.
 */
export function parseVietnameseNumber(raw: string): number {
	const text = raw.trim();
	if (!text) return Number.NaN;
	if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(text)) {
		return Number(text.replaceAll('.', '').replace(',', '.'));
	}
	if (/^-?[1-9]\d{0,2}(,000)+$/.test(text)) return Number(text.replaceAll(',', ''));
	return Number(text.replace(',', '.'));
}

/** Prefill text for a number input; round-trips through `parseVietnameseNumber`. */
export function toNumberInput(value: number | null | undefined): string {
	return value === null || value === undefined ? '' : String(value).replace('.', ',');
}
