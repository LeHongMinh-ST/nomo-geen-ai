import { describe, expect, it } from 'vitest';
import {
	answerQuestion,
	applySetupAnswer,
	buildVoiceLogDraft,
	extractProduction,
	parseArea,
	parseLocation,
} from '../mock-ai';
import {
	defaultSetupProfile,
	getSetupProfile,
	resetSetupProfile,
	saveSetupProfile,
} from '../setup-profile';
import type { SetupProfile } from '../types';

describe('voice setup parsing', () => {
	it('trích cây trồng, vật nuôi và ao cá từ câu trả lời mẫu', () => {
		const parsed = extractProduction(
			'Nhà tôi trồng cải ngọt, cà chua, bắp cải, nuôi hơn 30 con gà với cái ao cá',
		);
		expect(parsed.crops).toEqual(['Cải ngọt', 'Cà chua', 'Bắp cải']);
		expect(parsed.animals).toHaveLength(1);
		expect(parsed.animals[0]).toMatchObject({
			name: 'Gà',
			count: 30,
			label: 'Gà · 30 con',
		});
		expect(parsed.ponds.map((pond) => pond.name)).toEqual(['Ao cá']);
		expect(parsed.chips.map((chip) => chip.label)).toEqual([
			'Cải ngọt',
			'Cà chua',
			'Bắp cải',
			'Gà · 30 con',
			'Ao cá',
		]);
	});

	it('tách vị trí và diện tích', () => {
		expect(parseLocation('Xã Uy Nỗ, Đông Anh, Hà Nội')).toEqual({
			place: 'Xã Uy Nỗ, Đông Anh',
			city: 'Hà Nội',
		});
		expect(parseArea('Khoảng 1/3 sào')).toBe('1/3 sào');
		expect(parseArea('10 mét vuông')).toBe('10 m²');
		expect(parseArea('chưa rõ')).toBeNull();
	});

	it('ghép các câu trả lời thành hồ sơ thiết lập', () => {
		let profile: SetupProfile = defaultSetupProfile;
		const steps: [Parameters<typeof applySetupAnswer>[1], string][] = [
			['location', 'Xã Uy Nỗ, Đông Anh, Hà Nội'],
			['production', 'Nhà tôi trồng cải ngọt, cà chua, bắp cải, nuôi hơn 30 con gà với cái ao cá'],
			['area', 'Khoảng 1/3 sào'],
			['care', 'Gà nuôi thả vườn, ao cá chưa rõ diện tích'],
		];
		for (const [step, answer] of steps) {
			profile = applySetupAnswer(profile, step, answer).profile;
		}
		expect(profile.location).toEqual({ place: 'Xã Uy Nỗ, Đông Anh', city: 'Hà Nội' });
		expect(profile.areaLabel).toBe('Vườn rau khoảng 1/3 sào');
		expect(profile.crops).toEqual(['Cải ngọt', 'Cà chua', 'Bắp cải']);
		expect(profile.animals[0]).toMatchObject({ label: 'Gà · 30 con', detail: 'Nuôi thả vườn' });
		expect(profile.ponds[0]).toMatchObject({
			name: 'Ao cá',
			detail: 'Chưa rõ diện tích, hỏi sau',
		});
	});

	it('lưu và khôi phục hồ sơ mặc định', () => {
		const custom: SetupProfile = {
			...defaultSetupProfile,
			location: { place: 'Thôn 1, Mê Linh', city: 'Hà Nội' },
		};
		saveSetupProfile(custom);
		expect(getSetupProfile().location.place).toBe('Thôn 1, Mê Linh');
		resetSetupProfile();
		expect(getSetupProfile()).toEqual(defaultSetupProfile);
	});
});

describe('voice log draft', () => {
	it('tạo bản nháp nhật ký phun thuốc từ lời nói', () => {
		const transcript = 'Sáng nay tôi phun AbaGreen cho luống bắp cải, hết một bình 16 lít';
		const draft = buildVoiceLogDraft(transcript);
		expect(draft.requires_confirmation).toBe(true);
		expect(draft.intent).toBe('spraying');
		expect(draft.bundle).toHaveLength(2);
		expect(draft.bundle[0]).toMatchObject({
			entity_type: 'PRODUCTION_UNIT',
			payload: { name: 'Luống bắp cải', domain: 'CROP' },
		});
		expect(draft.bundle[1]).toMatchObject({
			entity_type: 'EVENT_LOG',
			payload: { event_type: 'spraying', note: transcript },
		});
		expect(draft.field_provenance.every((entry) => entry.source === 'user_voice')).toBe(true);
	});

	it('vẫn tạo nhật ký khi câu nói không khớp từ khoá', () => {
		const draft = buildVoiceLogDraft('Chiều nay nghỉ, không làm gì');
		expect(draft.bundle).toHaveLength(1);
		expect(draft.bundle[0]).toMatchObject({
			entity_type: 'EVENT_LOG',
			payload: { note: 'Chiều nay nghỉ, không làm gì' },
		});
	});
});

describe('mock answers', () => {
	it('trả lời câu hỏi gợi ý trên trang chủ', () => {
		expect(answerQuestion('Lá cà chua bị vàng là sao?').conclusion).toMatch(/vàng/i);
		expect(answerQuestion('Gà ủ rũ, đi phân trắng?').conclusion).toMatch(/cầu trùng|bạch lỵ/i);
		expect(answerQuestion('Phun thuốc hôm nay được không?').conclusion).toMatch(/Không nên phun/i);
		expect(answerQuestion('Thời tiết hôm nay thế nào?').conclusion).toMatch(/28°C/);
		expect(answerQuestion('Câu hỏi lạ').conclusion).toMatch(/chưa có đủ thông tin/i);
	});
});
