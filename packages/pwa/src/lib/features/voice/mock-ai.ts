import type { EntityDraft, EntityDraftBundleItem, FieldProvenance } from '#lib/features/capture';
import type { IconName } from '#lib/icons/paths';
import type {
	ParsedProduction,
	ProfileAnimal,
	ProfileEntity,
	ProfileLocation,
	ProfilePond,
	SetupProfile,
	SetupStepId,
} from './types';

const CROP_WORDS: [string, string][] = [
	['cai ngot', 'Cải ngọt'],
	['ca chua', 'Cà chua'],
	['bap cai', 'Bắp cải'],
	['cai bap', 'Bắp cải'],
	['rau cai', 'Rau cải'],
	['rau muong', 'Rau muống'],
	['khoai tay', 'Khoai tây'],
	['khoai lang', 'Khoai lang'],
	['dua leo', 'Dưa leo'],
	['ca tim', 'Cà tím'],
	['lua', 'Lúa'],
	['ngo', 'Ngô'],
	['dau', 'Đậu'],
];

const ANIMAL_WORDS: [string, string][] = [
	['ga', 'Gà'],
	['vit', 'Vịt'],
	['lon', 'Lợn'],
	['heo', 'Heo'],
	['bo', 'Bò'],
	['de', 'Dê'],
	['tho', 'Thỏ'],
];

const AREA_UNITS: Record<string, string> = {
	sao: 'sào',
	'hec ta': 'ha',
	'hec-ta': 'ha',
	ha: 'ha',
	công: 'công',
	cong: 'công',
	'met vuong': 'm²',
	m2: 'm²',
	'm²': 'm²',
};

export function normalizeText(text: string): string {
	return text
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/đ/g, 'd')
		.replace(/Đ/g, 'D')
		.toLowerCase();
}

function animalIcon(name: string): IconName {
	if (name === 'Gà') return 'ga';
	if (name === 'Lợn' || name === 'Heo') return 'lon';
	return 'trong-trot';
}

function hasWord(text: string, word: string): boolean {
	const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`\\b${escaped}\\b`).test(text);
}

export function extractProduction(input: string): ParsedProduction {
	const raw = input.trim();
	const norm = normalizeText(raw);
	const crops: string[] = [];
	for (const [key, label] of CROP_WORDS) {
		if (hasWord(norm, key) && !crops.includes(label)) crops.push(label);
	}

	const animals: ProfileAnimal[] = [];
	for (const match of norm.matchAll(/(\d+)\s*con\s*(ga|vit|lon|heo|bo|de|tho)/g)) {
		const count = Number(match[1]);
		const name = ANIMAL_WORDS.find(([key]) => key === match[2])?.[1] ?? match[2];
		if (animals.some((animal) => animal.name === name)) continue;
		animals.push({
			name,
			count,
			label: `${name} · ${count} con`,
			detail: norm.includes('tha vuon') ? 'Nuôi thả vườn' : 'Chưa ghi cách nuôi',
		});
	}
	for (const [key, name] of ANIMAL_WORDS) {
		if (!hasWord(norm, key)) continue;
		if (animals.some((animal) => animal.name === name)) continue;
		animals.push({
			name,
			label: name,
			detail: norm.includes('tha vuon') ? 'Nuôi thả vườn' : 'Chưa ghi cách nuôi',
		});
	}

	const ponds: ProfilePond[] = [];
	if (/\bao\b/.test(norm) && /\bca\b/.test(norm)) {
		ponds.push({
			name: 'Ao cá',
			detail: /(chua ro|khong ro|chua biet)/.test(norm)
				? 'Chưa rõ diện tích, hỏi sau'
				: 'Theo dõi thêm',
		});
	}

	const chips: ProfileEntity[] = [
		...crops.map((label): ProfileEntity => ({ label, icon: 'trong-trot' })),
		...animals.map(
			(animal): ProfileEntity => ({ label: animal.label, icon: animalIcon(animal.name) }),
		),
		...ponds.map((pond): ProfileEntity => ({ label: pond.name, icon: 'ca' })),
	];

	return { crops, animals, ponds, chips };
}

export function parseLocation(input: string): ProfileLocation {
	const parts = input
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean);
	if (parts.length === 0) return { place: 'Chưa rõ vị trí', city: '' };
	if (parts.length === 1) return { place: parts[0], city: '' };
	return {
		place: parts.slice(0, -1).join(', '),
		city: parts[parts.length - 1],
	};
}

export function parseArea(input: string): string | null {
	const norm = normalizeText(input);
	const match =
		/(\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?)\s*(sao|met vuong|m2|m²|ha|hec ta|hec-ta|cong)?/.exec(norm);
	if (!match) return null;
	const number = match[1].replace(/\s+/g, '').replace(',', '.');
	const unitKey = match[2] ?? '';
	const unit = AREA_UNITS[unitKey] ?? '';
	return unit ? `${number} ${unit}` : number;
}

export function applySetupAnswer(
	profile: SetupProfile,
	step: SetupStepId,
	input: string,
): { profile: SetupProfile; recorded: ProfileEntity[] } {
	const text = input.trim();

	if (step === 'location') {
		const location = parseLocation(text);
		const label = [location.place, location.city].filter(Boolean).join(', ');
		return {
			profile: { ...profile, location },
			recorded: [{ label, icon: 'vi-tri' }],
		};
	}

	if (step === 'production') {
		const parsed = extractProduction(text);
		if (parsed.chips.length === 0) {
			const fallback = text || 'Chưa rõ';
			return {
				profile: { ...profile, crops: [fallback], animals: [], ponds: [] },
				recorded: [{ label: fallback, icon: 'trong-trot' }],
			};
		}
		return {
			profile: {
				...profile,
				crops: parsed.crops,
				animals: parsed.animals,
				ponds: parsed.ponds,
			},
			recorded: parsed.chips,
		};
	}

	if (step === 'area') {
		const area = parseArea(text);
		return {
			profile: {
				...profile,
				areaLabel: area ? `Vườn rau khoảng ${area}` : 'Chưa rõ diện tích khu trồng',
			},
			recorded: [{ label: area ?? 'Chưa rõ diện tích', icon: 'nhan-dien' }],
		};
	}

	const norm = normalizeText(text);
	const animals = profile.animals.map((animal) => {
		let detail = animal.detail;
		if (norm.includes('tha vuon')) detail = 'Nuôi thả vườn';
		else if (norm.includes('nuoi nhot')) detail = 'Nuôi nhốt';
		return { ...animal, detail };
	});
	const ponds = profile.ponds.map((pond) => {
		let detail = pond.detail;
		if (/(chua ro|khong ro|chua biet)/.test(norm)) detail = 'Chưa rõ diện tích, hỏi sau';
		else {
			const area = parseArea(text);
			if (area) detail = `Ao khoảng ${area}`;
		}
		return { ...pond, detail };
	});
	const recorded: ProfileEntity[] = [
		...animals.map(
			(animal): ProfileEntity => ({
				label: `${animal.name}: ${animal.detail}`,
				icon: animalIcon(animal.name),
			}),
		),
		...ponds.map((pond): ProfileEntity => ({ label: `${pond.name}: ${pond.detail}`, icon: 'ca' })),
	];
	return { profile: { ...profile, animals, ponds }, recorded };
}

const EVENT_KEYWORDS: [RegExp, string][] = [
	[/phun/, 'spraying'],
	[/tuoi/, 'watering'],
	[/bon/, 'fertilizing'],
	[/thu hoach|hai|gat/, 'harvest'],
	[/cho an/, 'feeding'],
	[/thu trung/, 'egg_collection'],
	[/trong/, 'planting'],
];

export function buildVoiceLogDraft(text: string): EntityDraft {
	const raw = text.trim();
	const norm = normalizeText(raw);
	const eventType = EVENT_KEYWORDS.find(([pattern]) => pattern.test(norm))?.[1];
	const production = extractProduction(raw);
	const crop = production.crops[0];
	const animal = production.animals[0];
	const pond = production.ponds[0];
	const baseSubject = crop ?? animal?.name ?? pond?.name;
	const subject = crop && /\bluong\b/.test(norm) ? `Luống ${crop.toLowerCase()}` : baseSubject;

	const bundle: EntityDraftBundleItem[] = [];
	const provenance: FieldProvenance[] = [];

	if (subject) {
		const domain = crop ? 'CROP' : animal ? 'LIVESTOCK' : 'AQUA';
		bundle.push({
			entity_type: 'PRODUCTION_UNIT',
			operation: 'create',
			payload: { name: subject, domain },
		});
		provenance.push({
			path: 'bundle[0]',
			source: 'user_voice',
			raw,
			status: 'confirmed',
		});
	}

	const payload: Record<string, unknown> = {
		date: new Date().toISOString().slice(0, 10),
		note: raw,
	};
	if (eventType) payload.event_type = eventType;
	bundle.push({ entity_type: 'EVENT_LOG', operation: 'create', payload });
	provenance.push({
		path: `bundle[${bundle.length - 1}]`,
		source: 'user_voice',
		raw,
		status: 'confirmed',
	});

	return {
		draft_version: 1,
		intent: eventType ?? 'log_event',
		bundle,
		field_provenance: provenance,
		requires_confirmation: true,
	};
}
