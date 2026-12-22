import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import type { SessionContext } from '../../domain/follow-up.js';
import {
  asksForPrescription,
  asksHowToPlant,
  gardenCheckKind,
  productNamedIn,
  resumeGardenCheck,
  unitAskedAbout,
} from '../garden-check.js';

const snapshot = {
  sites: [
    { id: 's1', name: 'Luống 1' },
    { id: 's2', name: 'Luống 2' },
  ],
  units: [
    { id: 'u1', siteId: 's1', speciesLabel: 'Rau cải', status: 'ACTIVE' },
    { id: 'u2', siteId: 's2', speciesLabel: 'Rau muống', status: 'ACTIVE' },
  ],
} as unknown as ContextSnapshot;

describe('questions answered from the garden records', () => {
  it.each([
    ['Sản phẩm nhà tôi có đáp ứng các tiêu chí VietGAP không?', 'STANDARDS'],
    ['Tiêu chuẩn VietGAP là gì?', null],
    ['Tôi dùng loại phân này có phù hợp không?', 'PRODUCT'],
    ['Phân NPK có hợp với rau muống không?', 'PRODUCT'],
    ['Đất nhà tôi có phù hợp trồng cải không?', null],
    ['Rau nhà tôi có dấu hiệu bị bệnh này không?', null],
  ])('%s → %s', (text, kind) => {
    expect(gardenCheckKind(text)).toBe(kind);
  });

  it.each([
    ['Tôi dùng loại phân này có phù hợp không?', undefined],
    ['Phân bón này dùng được không?', undefined],
    ['Tôi dùng phân NPK Đầu Trâu cho rau có hợp không?', 'phân NPK Đầu Trâu'],
    ['Tôi dùng thuốc AbaGreen 3.6EC có phù hợp không?', 'thuốc AbaGreen 3.6EC'],
  ])('names the product in "%s"', (text, product) => {
    expect(productNamedIn(text)).toBe(product);
  });

  it.each([
    ['Tôi dùng thuốc AbaGreen 3.6EC có phù hợp không?', false],
    ['Thuốc AbaGreen liều bao nhiêu thì phù hợp không?', true],
    ['Dùng thuốc gì cho phù hợp không?', true],
    ['Dùng loại thuốc nào phù hợp không?', true],
    ['Phun bao nhiêu ml thuốc AbaGreen cho rau?', true],
  ])('still refuses to prescribe: %s → %s', (text, refused) => {
    expect(asksForPrescription(text)).toBe(refused);
  });

  it('recognises a how-to-plant question', () => {
    expect(
      asksHowToPlant('Tôi muốn bắt đầu trồng rau cải, nên làm thế nào?'),
    ).toBe(true);
    expect(asksHowToPlant('Tôi muốn trồng rau cải')).toBe(false);
  });

  it('takes the named crop first and otherwise asks which one', () => {
    const asked = (text: string, screen?: string) =>
      unitAskedAbout(snapshot, text, screen);
    expect(asked('muốn trồng rau cải, nên làm sao?', 'u2').unit?.id).toBe('u1');
    expect(asked('bao giờ thu hoạch?', 'u2').unit?.id).toBe('u2');
    expect(asked('bao giờ thu hoạch?').choices).toEqual([
      { value: 'unit:u1', label: 'Rau cải - Luống 1' },
      { value: 'unit:u2', label: 'Rau muống - Luống 2' },
    ]);
  });

  it('continues only when the reply answers what was asked', () => {
    const session = {
      messages: [
        {
          role: 'ASSISTANT',
          metadata: {
            gardenCheck: { kind: 'HARVEST', question: 'Q?', awaiting: 'UNIT' },
          },
        },
      ],
    } as unknown as SessionContext;
    const resume = (text: string, choice?: string) =>
      resumeGardenCheck(session, snapshot, text, choice);
    const expected = { kind: 'HARVEST', question: 'Q?', unitId: 'u2' };
    expect(resume('rau muống')).toEqual(expected);
    expect(resume('x', 'unit:u2')).toEqual(expected);
    expect(resume('x', 'unit:other')).toBeNull();
    expect(resume('Rau muống tưới thế nào?')).toBeNull();
  });
});
