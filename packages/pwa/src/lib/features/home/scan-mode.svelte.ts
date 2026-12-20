export type ScanField = 'crop' | 'livestock' | 'aquaculture';

const VALID_FIELDS: ScanField[] = ['crop', 'livestock', 'aquaculture'];

let currentField = $state<ScanField>('crop');

export function isScanField(value: string | null | undefined): value is ScanField {
	return value === 'crop' || value === 'livestock' || value === 'aquaculture';
}

export function parseScanField(value: string | null | undefined): ScanField | undefined {
	if (!value) return undefined;
	const normalized = value.trim().toLowerCase();
	if (isScanField(normalized)) return normalized;
	if (normalized === 'herd' || normalized === 'animal' || normalized === 'chan-nuoi') {
		return 'livestock';
	}
	if (
		normalized === 'pond' ||
		normalized === 'fish' ||
		normalized === 'aquatic' ||
		normalized === 'thuy-san'
	) {
		return 'aquaculture';
	}
	if (normalized === 'plant' || normalized === 'trong-trot') return 'crop';
	return undefined;
}

export function getScanField(): ScanField {
	return currentField;
}

export function setScanField(field: ScanField): void {
	if (VALID_FIELDS.includes(field)) currentField = field;
}
