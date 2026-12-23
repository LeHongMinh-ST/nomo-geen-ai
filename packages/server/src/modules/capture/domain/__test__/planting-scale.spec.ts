import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import {
  deferPlantingScale,
  plantingScaleQuestion,
  plantingScaleReply,
} from '../planting-scale.js';

function planting(
  ref: string,
  site: Record<string, unknown>,
  unit: Record<string, unknown>,
): CaptureDraftInput[] {
  const draft = (
    entityType: CaptureDraftInput['entityType'],
    payload: Record<string, unknown>,
  ): CaptureDraftInput => ({
    operation: 'CREATE',
    entityType,
    payload: { intent: 'create_crop_planting', ...payload },
    fieldProvenance: [],
    missingRequired: [],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  });
  return [
    draft('SITE', { localRef: ref, ...site }),
    draft('PRODUCTION_UNIT', { siteRef: ref, ...unit }),
  ];
}

const herd = (site = {}, unit = {}) =>
  planting(
    's1',
    { siteType: 'CHUONG', name: 'Chuồng Gà', ...site },
    { domain: 'LIVESTOCK', speciesLabel: 'Gà', ...unit },
  );
const bed = (site = {}, unit = {}, ref = 's2') =>
  planting(
    ref,
    { siteType: 'LUONG', name: 'Luống Cải ngọt', ...site },
    { domain: 'CROP', speciesLabel: 'Cải ngọt', ...unit },
  );

describe('plantingScaleQuestion', () => {
  it('asks for exactly what is still unknown', () => {
    expect(plantingScaleQuestion(herd(), 0)?.question).toBe(
      'Bạn nuôi bao nhiêu con gà, và Chuồng Gà rộng khoảng bao nhiêu mét vuông?',
    );
    expect(plantingScaleQuestion(herd({ areaM2: 20 }), 0)?.question).toBe(
      'Bạn nuôi bao nhiêu con gà?',
    );
    const area = plantingScaleQuestion(herd({}, { stockCount: 30 }), 0);
    expect(area?.question).toBe('Chuồng Gà rộng khoảng bao nhiêu mét vuông?');
    expect(area?.options).toHaveLength(3);
    expect(plantingScaleQuestion(bed(), 0)?.question).toBe(
      'Luống Cải ngọt rộng khoảng bao nhiêu mét vuông?',
    );
  });

  it('stops when known, put off, asked too often or not its business', () => {
    expect(
      plantingScaleQuestion(herd({ areaM2: 20 }, { stockCount: 30 }), 0),
    ).toBeNull();
    expect(plantingScaleQuestion(herd(), 3)).toBeNull();
    expect(plantingScaleQuestion(bed({ siteType: 'CHAU' }), 0)).toBeNull();
    expect(plantingScaleQuestion(bed({}, { planned: true }), 0)).toBeNull();
    expect(plantingScaleQuestion(bed({ reuseSiteId: 'x' }), 0)).toBeNull();
    const both = [...bed({ areaM2: 10 }), ...herd()];
    expect(deferPlantingScale(both, 'để sau')).toBe(true);
    expect(plantingScaleQuestion(both, 1)).toBeNull();
  });
});

describe('plantingScaleReply', () => {
  it.each([
    'Diện tích là 20 mét vuông khoảng 30 con',
    'chuồng gà rộng hai mươi mét vuông, nuôi ba mươi con',
    'khoảng 30 con gà thôi',
  ])('takes "%s" for the open herd without being asked', (text) => {
    expect(plantingScaleReply(herd(), text, false)).not.toBeNull();
  });

  it.each([
    'Hôm nay cho 30 con gà ăn',
    'Luống rau muống rộng 20 mét vuông',
    '20 mét vuông nuôi 30 con được không',
    'Hôm nay tưới rau muống',
    'Gà chết 3 con',
  ])('leaves "%s" to the normal flow', (text) => {
    expect(plantingScaleReply(herd(), text, false)).toBeNull();
  });

  it('is lenient once asked, but not with other news', () => {
    const said = 'nhà em chắc độ 20 mét vuông, mua về ba mươi con';
    expect(plantingScaleReply(herd(), said, false)).toBeNull();
    expect(plantingScaleReply(herd(), said, true)).not.toBeNull();
    expect(plantingScaleReply(herd(), 'Gà chết 3 con', true)).toBeNull();
    expect(plantingScaleReply(herd(), 'Cho 30 con gà ăn', true)).toBeNull();
  });

  it('reads a bare number only when one thing was asked', () => {
    const count = herd({ areaM2: 20 });
    expect(plantingScaleReply(count, 'khoảng 30', true)?.text).toBe(
      'khoảng 30 con',
    );
    expect(plantingScaleReply(count, 'khoảng 30', false)).toBeNull();
    expect(plantingScaleReply(herd(), '30', true)).toBeNull();
    expect(plantingScaleReply(bed(), 'chừng 20 mét', true)?.text).toBe(
      'chừng 20 mét vuông',
    );
  });

  it('gives the size to the planting that is named, else the one asked', () => {
    const [, , site, unit] = [...bed(), ...herd()];
    expect(
      plantingScaleReply([...bed(), site, unit], 'gà 30 con', false)?.drafts,
    ).toEqual([site, unit]);
    const known = bed({ areaM2: 10 });
    expect(
      plantingScaleReply([...known, site, unit], '20 m2, 30 con', true)?.drafts,
    ).toEqual([site, unit]);
  });
});
