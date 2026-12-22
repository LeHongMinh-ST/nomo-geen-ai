import { matchCareUnitByText } from '../unit-match.js';

const unit = (speciesLabel: string, name: string) => ({
  speciesLabel,
  site: { name },
});

describe('matchCareUnitByText with a group name', () => {
  const sweet = unit('Cải ngọt', 'Luống 1');
  const chili = unit('Ớt', 'Chậu ớt');

  it.each(['Hôm nay đã tưới rau cải', 'Hái 5 kg cải, loại tốt'])(
    'takes the only bed of the group: %s',
    (text) => {
      expect(matchCareUnitByText([sweet, chili], text)).toBe(sweet);
    },
  );

  it('asks when the group has two beds, or another kind was named', () => {
    const green = unit('Cải xanh', 'Luống 2');
    expect(matchCareUnitByText([sweet, green], 'tưới rau cải')).toBeNull();
    expect(matchCareUnitByText([sweet], 'tưới cải xanh')).toBeNull();
    expect(matchCareUnitByText([sweet], 'cải tạo đất')).toBeNull();
    expect(matchCareUnitByText([sweet], 'dọn cái luống')).toBeNull();
  });
});
