import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { applyHarvestReply } from '../drafting/capture-harvest-draft.js';
import { askForMissingSlot } from '../drafting/capture-prompts.js';

const harvest = (missing: string): CaptureDraftInput => ({
  operation: 'CREATE',
  entityType: 'EVENT_LOG',
  payload: { intent: 'record_harvest' },
  fieldProvenance: [],
  missingRequired: [missing],
  missingRecommended: [],
  warnings: [],
  status: 'DRAFT',
});

describe('applyHarvestReply', () => {
  it('keeps the quality said next to "chưa cân được"', () => {
    const asked = 'Chưa cân được, chất lượng khá';
    const quality = harvest('harvestQuality');
    applyHarvestReply([quality], asked, 'user_text', []);
    expect(quality.payload.quality).toBe('fair');
    expect(quality.payload.qualityUnknown).toBeUndefined();
    const amount = harvest('harvestQuantity');
    applyHarvestReply([amount], asked, 'user_text', []);
    expect(amount.payload).toMatchObject({
      quality: 'fair',
      quantityUnknown: true,
    });
  });
});

describe('harvest questions', () => {
  const ask = (domain: string, speciesLabel: string, outputType?: string) => {
    const about = {
      domain,
      speciesLabel,
      ...(outputType ? { outputType } : {}),
    };
    const { question, options } = askForMissingSlot(
      ['harvestQuantity'],
      [],
      about,
    );
    return `${question} [${options[0]?.label}] ${
      askForMissingSlot(['harvestQuality'], [], about).question
    }`;
  };

  it('uses the words of the species', () => {
    expect([
      ask('CROP', 'Cải ngọt'),
      ask('LIVESTOCK', 'Gà'),
      ask('LIVESTOCK', 'Gà đẻ'),
      ask('LIVESTOCK', 'Gà đẻ', 'MEAT'),
      ask('LIVESTOCK', 'Bò sữa'),
      ask('LIVESTOCK', 'Ong mật'),
      ask('AQUA', 'Cá rô phi'),
    ]).toMatchInlineSnapshot(`
      [
        "Bạn thu được bao nhiêu cải ngọt? Nói theo kg hay số bó đều được. [Chưa cân] Chất lượng cải ngọt đợt này thế nào?",
        "Bạn xuất chuồng bao nhiêu con gà? Nói số con hay số kg đều được. [Chưa đếm] Chất lượng gà đợt này thế nào?",
        "Bạn nhặt được bao nhiêu quả trứng? [Chưa đếm] Chất lượng trứng đợt này thế nào?",
        "Bạn xuất chuồng bao nhiêu con gà đẻ? Nói số con hay số kg đều được. [Chưa đếm] Chất lượng gà đẻ đợt này thế nào?",
        "Bạn vắt được bao nhiêu lít sữa? [Chưa đong] Chất lượng sữa đợt này thế nào?",
        "Bạn thu được bao nhiêu mật ong? Nói theo kg hay lít đều được. [Chưa cân] Chất lượng mật ong đợt này thế nào?",
        "Bạn thu được bao nhiêu cá rô phi? Nói theo kg hay số con đều được. [Chưa cân] Chất lượng cá rô phi đợt này thế nào?",
      ]
    `);
  });

  it('counts each crop the way it is sold', () => {
    const units = (domain: string, name: string) =>
      /Nói theo (.+?)(?: đều| là) được/.exec(ask(domain, name))?.[1];
    for (const [expected, names] of Object.entries({
      'kg hay số bó': 'Rau muống,Cải xanh,Rau khoai lang,Hành lá,Đậu đũa',
      'kg hay số quả': 'Cà chua,Dưa leo,Ớt,Bí ngô,Đậu bắp,Xoài',
      'kg hay số củ': 'Khoai lang,Cà rốt,Củ cải,Cải củ,Hành tây,Su hào',
      'kg hay số bắp': 'Ngô,Bắp cải,Cải bắp',
      'kg, số nải hay số buồng': 'Chuối',
      'số bông hay số bó': 'Hoa cúc,Hoa hồng',
      'kg, tạ hay tấn': 'Lúa,Cà phê,Đậu tương,Chè,Mía',
      kg: 'Nấm rơm,Súp lơ,Cải thảo,Cây lạ',
    })) {
      for (const name of names.split(',')) {
        expect([name, units('CROP', name)]).toEqual([name, expected]);
      }
    }
    expect(units('AQUA', 'Tôm sú')).toBe('kg hay tạ');
    expect(units('AQUA', 'Ngao')).toBe('kg hay tạ');
    expect(units('AQUA', 'Lươn')).toBe('kg hay số con');
  });

  it('counts bees in colonies', () => {
    const scale = (speciesLabel: string) =>
      askForMissingSlot(['productionScale'], [], {
        domain: 'LIVESTOCK',
        speciesLabel,
      }).question;
    expect(scale('Ong mật')).toBe('Bạn nuôi khoảng bao nhiêu đàn ong mật?');
    expect(scale('Gà')).toBe('Bạn nuôi khoảng bao nhiêu con gà?');
  });

  it('offers only the work and products that exist for the animal', () => {
    const labels = (slot: string, domain?: string) =>
      askForMissingSlot([slot], [], {
        ...(domain ? { domain, speciesLabel: 'Gà' } : {}),
      }).options.map((option) => option.label);
    expect(labels('eventType', 'LIVESTOCK')).toEqual([
      'Cho ăn',
      'Cân mẫu',
      'Quan sát',
    ]);
    expect(labels('eventType')).toHaveLength(8);
    expect(labels('outputType', 'LIVESTOCK')).toEqual(['Thịt', 'Trứng', 'Sữa']);
  });
});

describe('harvest of an animal', () => {
  const units = [
    {
      id: 'hens',
      speciesLabel: 'Gà',
      siteId: 's',
      domain: 'LIVESTOCK',
      site: { id: 's', name: 'Chuồng gà', type: 'CHUONG' },
    },
  ];
  const reply = (text: string) => {
    const draft = harvest('harvestQuantity');
    draft.payload.unitId = 'hens';
    applyHarvestReply([draft], text, 'user_text', units);
    return draft.payload;
  };

  it('reads a bare number as animals and "quả" as eggs', () => {
    expect(reply('Khoảng 20')).toMatchObject({
      quantity: 20,
      quantityUnit: 'con',
    });
    expect(reply('50 kg')).toMatchObject({ quantity: 50, quantityUnit: 'kg' });
    expect(reply('30 quả')).toMatchObject({ quantityUnit: 'trứng' });
    expect(reply('chưa đếm')).toMatchObject({ quantityUnknown: true });
  });

  it('never calls a flock produce, which would hide its waiting time', () => {
    const draft = harvest('target');
    draft.payload.note = 'Tôi muốn khai báo thu hoạch một đàn gà';
    draft.payload.outputType = 'PRODUCE';
    applyHarvestReply([draft], 'hens', 'user_chip', units);
    expect(draft.payload.unitId).toBe('hens');
    expect(draft.payload.outputType).toBeUndefined();
  });
});
