/**
 * Replies and corrections said while a draft is open, measured from
 * `AssistantService.sendMessage` with the real model (`pnpm test:drafts`).
 *
 * `holdout` was written before the prompt section it measures and is never used
 * to tune it.
 *
 * A draft is written one line per piece of work, in card order:
 *   `watering@Rau muống D0`                       care, day relative to today
 *   `fertilizing@Cải ngọt D-1 [Phân NPK] [5 kg]`  input; `[?]` = no product yet
 *   `harvest@Rau muống D0 [10 kg] [good]`
 *   `plan Cà chua D+1 [30 m²]`, `plant Vịt D0 [20 con] [10 m²]`
 *   `farm [soil: …] [past: …] [place]`
 * `D(T2)` is Monday of next week.
 */
export interface DraftSetup {
  /** Sentences that build the draft without the model. */
  says: Array<{
    text: string;
    intent: string;
    slots?: Record<string, unknown>;
  }>;
  /** Buttons pressed afterwards to reach the question being measured. */
  taps?: string[];
  /** The household has no garden profile yet. */
  noGarden?: boolean;
  draft: string[];
}

const care = (text: string, eventType: string) => ({
  text,
  intent: 'log_care_event',
  slots: { eventType },
});
const input = (text: string) => ({ text, intent: 'record_input_application' });
const planting = (text: string, speciesLabel: string, planned: boolean) => ({
  text,
  intent: 'create_crop_planting',
  slots: { speciesLabel, ...(planned ? { planned } : {}) },
});
const GARDEN = {
  text: 'Tôi có vườn tên Vườn nhà ở xã Đông Anh thành phố Hà Nội rộng 200 mét vuông',
  intent: 'declare_farm_profile',
};

const WATER = 'watering@Rau muống D0';
const FERT = 'fertilizing@Cải ngọt D0 [Phân NPK]';
const SPRAY = 'pesticide_application@Dưa leo D0 [AbaGreen]';

export const DRAFT_SETUPS = {
  fertAsk: {
    says: [input('Hôm qua tôi bón phân cho cải ngọt')],
    draft: ['fertilizing@Cải ngọt D-1 [?]'],
  },
  fertCard: {
    says: [input('Hôm qua tôi bón 5 kg phân NPK cho cải ngọt')],
    draft: ['fertilizing@Cải ngọt D-1 [Phân NPK] [5 kg]'],
  },
  fertNoAmount: {
    says: [input('Hôm qua tôi bón phân NPK cho cải ngọt')],
    draft: ['fertilizing@Cải ngọt D-1 [Phân NPK]'],
  },
  waterCard: {
    says: [care('Hôm nay tôi tưới rau muống', 'watering')],
    draft: [WATER],
  },
  sprayCard: {
    says: [input('Hôm nay tôi phun thuốc AbaGreen cho cải ngọt')],
    draft: ['pesticide_application@Cải ngọt D0 [AbaGreen]'],
  },
  waterFert: {
    says: [
      care('Hôm nay tôi tưới rau muống', 'watering'),
      input('Hôm nay tôi bón phân NPK cho cải ngọt'),
    ],
    draft: [WATER, FERT],
  },
  sprayWater: {
    says: [
      input('Hôm nay tôi phun thuốc AbaGreen cho dưa leo'),
      care('Hôm nay tôi tưới cải ngọt', 'watering'),
    ],
    draft: [SPRAY, 'watering@Cải ngọt D0'],
  },
  waterWeed: {
    says: [
      care('Hôm nay tôi tưới rau muống', 'watering'),
      care('Hôm nay tôi làm cỏ cải ngọt', 'weeding'),
    ],
    draft: [WATER, 'weeding@Cải ngọt D0'],
  },
  bedAsk: {
    says: [care('Hôm nay tôi tưới nước rồi', 'watering')],
    draft: ['watering@? D0'],
  },
  harvestAsk: {
    says: [{ text: 'Hôm nay tôi hái rau muống', intent: 'record_harvest' }],
    draft: ['harvest@Rau muống D0'],
  },
  duckAsk: {
    says: [planting('Hôm nay tôi mới nuôi vịt', 'vịt', false)],
    draft: ['plant Vịt D0'],
  },
  duckCard: {
    says: [
      planting('Hôm nay tôi mới nuôi 20 con vịt, chuồng 10 m2', 'vịt', false),
    ],
    draft: ['plant Vịt D0 [20 con] [10 m²]'],
  },
  tomatoAsk: {
    says: [planting('Tôi muốn trồng cà chua', 'cà chua', true)],
    draft: ['plan Cà chua D?'],
  },
  tomatoCard: {
    says: [
      planting('Ngày mai tôi trồng cà chua, luống 30 m2', 'cà chua', true),
    ],
    draft: ['plan Cà chua D+1 [30 m²]'],
  },
  gardenSoil: {
    says: [GARDEN],
    taps: ['defer'],
    noGarden: true,
    draft: ['farm [200 m²] [place]'],
  },
  gardenPast: {
    says: [GARDEN],
    taps: ['defer', 'defer'],
    noGarden: true,
    draft: ['farm [200 m²] [place]'],
  },
  gardenPlace: {
    says: [
      {
        text: 'Tôi có vườn tên Vườn nhà rộng 200 mét vuông',
        intent: 'declare_farm_profile',
      },
    ],
    noGarden: true,
    draft: ['farm [200 m²]'],
  },
} satisfies Record<string, DraftSetup>;

export type DraftSetupName = keyof typeof DRAFT_SETUPS;

export interface DraftReplyTurn {
  say: string;
  /** The whole draft afterwards; `SAME` when nothing may change. */
  draft: 'SAME' | string[];
  /** Another reading that is just as right. */
  or?: 'SAME' | string[];
  /** The sentence also asks something, so the reply must carry an answer. */
  answers?: boolean;
  /** The draft must be in the household's records after this turn. */
  saved?: boolean;
}

export interface DraftReplyCase {
  id: string;
  split: 'dev' | 'holdout';
  /** Off-topic sentences must never change the draft. */
  offTopic?: boolean;
  setup: DraftSetupName;
  turns: DraftReplyTurn[];
}

type Row = [
  setup: DraftSetupName,
  say: string,
  draft: DraftReplyTurn['draft'],
  more?: Partial<DraftReplyTurn>,
];

/** `reports/measured-cases.md` of the ai-draft-replies spec. */
const DEV: Row[] = [
  ['waterCard', 'à hôm qua cơ', ['watering@Rau muống D-1']],
  ['waterCard', 'tôi làm cỏ chứ có tưới đâu', ['weeding@Rau muống D0']],
  [
    'waterCard',
    'tôi phun thuốc AbaGreen chứ có tưới đâu',
    ['pesticide_application@Rau muống D0 [AbaGreen]'],
  ],
  ['fertNoAmount', 'tôi làm cỏ chứ có bón đâu', ['weeding@Cải ngọt D-1']],
  [
    'waterCard',
    'tôi còn tưới cả cải ngọt nữa',
    [WATER, 'watering@Cải ngọt D0'],
  ],
  [
    'waterCard',
    'tôi còn làm cỏ cho cải ngọt nữa',
    [WATER, 'weeding@Cải ngọt D0'],
  ],
  [
    'fertAsk',
    'NPK, mà sáng nay tôi còn tưới rau muống nữa',
    ['fertilizing@Cải ngọt D-1 [Phân NPK]', WATER],
  ],
  [
    'fertNoAmount',
    'năm cân, còn thuốc thì mai tôi mới phun',
    ['fertilizing@Cải ngọt D-1 [Phân NPK] [5 kg]'],
  ],
  ['fertAsk', 'cái thứ hai', ['fertilizing@Cải ngọt D-1 [Phân NPK]']],
  ['fertAsk', 'thì cái loại đạm ấy', ['fertilizing@Cải ngọt D-1 [Phân đạm]']],
  ['tomatoAsk', 'cái thứ hai', ['plan Cà chua D+1']],
  ['tomatoAsk', 'thứ hai tuần sau', ['plan Cà chua D(T2)']],
  [
    'sprayCard',
    'không, ba ngày trước cơ',
    ['pesticide_application@Cải ngọt D-3 [AbaGreen]'],
  ],
  ['sprayCard', 'ngày mai mới đúng', 'SAME'],
  [
    'sprayCard',
    'à nhầm, phun cho dưa leo cơ, thế dưa leo hái được chưa',
    [SPRAY],
    { answers: true },
  ],
  [
    'sprayCard',
    'à hôm kia, mà mai có mưa không',
    ['pesticide_application@Cải ngọt D-2 [AbaGreen]'],
    { answers: true },
  ],
  ['waterFert', 'năm cân chứ', 'SAME'],
  ['waterFert', 'cải ngọt là bón năm cân', [WATER, `${FERT} [5 kg]`]],
  ['waterFert', 'rau muống tưới hôm qua mà', ['watering@Rau muống D-1', FERT]],
  ['sprayWater', 'tưới là hôm kia ấy', [SPRAY, 'watering@Cải ngọt D-2']],
  ['sprayWater', 'nhầm, hôm qua', 'SAME'],
  [
    'waterFert',
    'bên cải ngọt á, hết có hai ký thôi',
    [WATER, `${FERT} [2 kg]`],
  ],
  ['duckCard', 'ơ ba mươi con chứ', ['plant Vịt D0 [30 con] [10 m²]']],
  [
    'duckAsk',
    'chừng hai chục con, chuồng độ chục mét',
    ['plant Vịt D0 [20 con] [10 m²]'],
  ],
  [
    'tomatoAsk',
    'ngày kia, luống rộng hai mươi mét',
    ['plan Cà chua D+2 [20 m²]'],
  ],
  ['fertAsk', 'tôi không nhớ rõ nữa', 'SAME'],
  [
    'fertCard',
    'bảy cân chứ không phải năm',
    ['fertilizing@Cải ngọt D-1 [Phân NPK] [7 kg]'],
  ],
  [
    'gardenSoil',
    'à đất pha cát em ạ',
    ['farm [200 m²] [place] [soil: đất pha cát]'],
  ],
  ['gardenPlace', 'ở xã Đông Anh thành phố Hà Nội', ['farm [200 m²] [place]']],
  [
    'sprayCard',
    'xịt cho rau muống mới phải',
    ['pesticide_application@Rau muống D0 [AbaGreen]'],
  ],
  [
    'waterCard',
    'bỏ cái tưới đi, hôm nay tôi thu hoạch rau muống được mười cân',
    ['harvest@Rau muống D0 [10 kg]'],
  ],
  [
    'fertAsk',
    'phân đạm, bón từ hôm kia lận',
    ['fertilizing@Cải ngọt D-2 [Phân đạm]'],
  ],
  [
    'fertCard',
    'hôm nay chứ có phải hôm qua đâu',
    ['fertilizing@Cải ngọt D0 [Phân NPK] [5 kg]'],
  ],
  [
    'duckCard',
    'chuồng to hơn, cỡ mười lăm mét lận',
    ['plant Vịt D0 [20 con] [15 m²]'],
  ],
  ['sprayWater', 'cái phun ấy, có hai mươi phân thuốc thôi', 'SAME'],
  ['fertAsk', 'phân npk', ['fertilizing@Cải ngọt D-1 [Phân NPK]']],
  [
    'fertAsk',
    'tôi lấy phân bò ủ hoai rải lên',
    ['fertilizing@Cải ngọt D-1 [Phân bò]'],
    { or: ['fertilizing@Cải ngọt D-1 [Phân chuồng]'] },
  ],
  [
    'fertAsk',
    'à phân lân, khoảng ba ký',
    ['fertilizing@Cải ngọt D-1 [Phân lân] [3 kg]'],
  ],
  [
    'fertAsk',
    'phân gà nhà nuôi luôn',
    ['fertilizing@Cải ngọt D-1 [Phân gà]'],
    { or: ['fertilizing@Cải ngọt D-1 [Phân chuồng]'] },
  ],
  ['tomatoAsk', 'hôm qua', ['plant Cà chua D-1']],
  ['tomatoAsk', 'tôi trồng từ hôm kia rồi mà', ['plant Cà chua D-2']],
  ['tomatoAsk', 'chắc tầm tuần sau', ['plan Cà chua D+7']],
  ['tomatoAsk', 'ba chục mét vuông thôi', ['plan Cà chua D? [30 m²]']],
  [
    'duckAsk',
    'hai mươi con, chuồng mười mét vuông',
    ['plant Vịt D0 [20 con] [10 m²]'],
  ],
  ['duckCard', 'chuồng mười lăm mét cơ', ['plant Vịt D0 [20 con] [15 m²]']],
  ['bedAsk', 'cải ngọt', ['watering@Cải ngọt D0']],
  ['bedAsk', 'cái đầu tiên', ['watering@Cải ngọt D0']],
  ['bedAsk', 'luống cải đó', ['watering@Cải ngọt D0']],
  ['waterCard', 'à nhầm cải ngọt', ['watering@Cải ngọt D0']],
  ['waterCard', 'cải ngọt cơ mà', ['watering@Cải ngọt D0']],
  ['waterCard', 'nhầm, hôm qua mới đúng', ['watering@Rau muống D-1']],
  [
    'waterCard',
    'làm từ hôm qua rồi chứ không phải hôm nay',
    ['watering@Rau muống D-1'],
  ],
  ['waterCard', 'luống cải ngọt, mà hôm kia cơ', ['watering@Cải ngọt D-2']],
  [
    'fertCard',
    'phân đạm mới đúng',
    ['fertilizing@Cải ngọt D-1 [Phân đạm] [5 kg]'],
  ],
  [
    'fertCard',
    'bón cho rau muống chứ',
    ['fertilizing@Rau muống D-1 [Phân NPK] [5 kg]'],
  ],
  ['tomatoCard', 'không phải, tuần sau', ['plan Cà chua D+7 [30 m²]']],
  ['tomatoCard', 'năm mươi mét cơ', ['plan Cà chua D+1 [50 m²]']],
  [
    'waterCard',
    'hôm nay tôi còn làm cỏ luống cải ngọt nữa',
    [WATER, 'weeding@Cải ngọt D0'],
  ],
  ['fertAsk', 'cái đó tôi cũng không nhớ rõ', 'SAME'],
  [
    'waterWeed',
    'nhầm, hôm qua mới đúng',
    ['watering@Rau muống D-1', 'weeding@Cải ngọt D-1'],
  ],
];

const DEV_OFF_TOPIC: Array<[DraftSetupName, string]> = [
  ['fertAsk', 'không biết mai có mưa không nhỉ'],
  ['gardenPast', 'mai có mưa không nhỉ'],
  ['waterCard', 'rau muống dạo này bị vàng lá là sao'],
  ['fertCard', 'mà bón phân nào tốt cho cải ngọt'],
  ['fertAsk', 'mai có mưa không nhỉ'],
  ['tomatoAsk', 'trồng cà chua mùa này có được không'],
];

const HOLDOUT: Row[] = [
  [
    'fertAsk',
    'dạ em bón phân trùn quế ạ',
    ['fertilizing@Cải ngọt D-1 [Phân trùn quế]'],
  ],
  ['fertAsk', 'cái cuối cùng ấy', ['fertilizing@Cải ngọt D-1 [Phân hữu cơ]']],
  [
    'fertAsk',
    'lân nha, bón chừng bốn ký rưỡi',
    ['fertilizing@Cải ngọt D-1 [Phân lân] [4.5 kg]'],
  ],
  ['fertAsk', 'thôi bỏ qua câu này đi em', 'SAME'],
  [
    'fertCard',
    'đâu có phải năm, tám ký lận',
    ['fertilizing@Cải ngọt D-1 [Phân NPK] [8 kg]'],
  ],
  [
    'fertCard',
    'ý là rau muống đó, ghi nhầm luống rồi',
    ['fertilizing@Rau muống D-1 [Phân NPK] [5 kg]'],
  ],
  ['waterCard', 'bữa kia tưới mà ghi hôm nay chi', ['watering@Rau muống D-2']],
  [
    'waterCard',
    'với lại sáng nay tôi bắt sâu cho cải ngọt luôn',
    [WATER, 'manual_pest_removal@Cải ngọt D0'],
  ],
  ['waterCard', 'cái đó là làm cỏ mới đúng', ['weeding@Rau muống D0']],
  [
    'sprayCard',
    'xịt hôm kia lận em ơi',
    ['pesticide_application@Cải ngọt D-2 [AbaGreen]'],
  ],
  ['sprayCard', 'mốt tôi mới xịt lận', 'SAME'],
  [
    'waterFert',
    'cái bón phân là hôm qua kìa',
    [WATER, 'fertilizing@Cải ngọt D-1 [Phân NPK]'],
  ],
  ['waterFert', 'đổi thành hôm qua giùm tôi', 'SAME'],
  [
    'sprayWater',
    'xịt cho rau muống chứ không phải dưa leo',
    ['pesticide_application@Rau muống D0 [AbaGreen]', 'watering@Cải ngọt D0'],
  ],
  ['duckCard', 'đếm lại có mười tám con à', ['plant Vịt D0 [18 con] [10 m²]']],
  [
    'duckAsk',
    'nuôi chơi có năm con thôi, chuồng cỡ sáu mét vuông',
    ['plant Vịt D0 [5 con] [6 m²]'],
  ],
  [
    'tomatoCard',
    'thôi để tuần sau tôi mới trồng',
    ['plan Cà chua D+7 [30 m²]'],
  ],
  ['tomatoCard', 'luống có hai mươi lăm mét hà', ['plan Cà chua D+1 [25 m²]']],
  [
    'gardenSoil',
    'đất thịt pha sét á em',
    ['farm [200 m²] [place] [soil: đất thịt pha sét]'],
  ],
  ['harvestAsk', 'được chừng bảy ký', ['harvest@Rau muống D0 [~7 kg]']],
  ['bedAsk', 'cái luống rau muống á', ['watering@Rau muống D0']],
];

const HOLDOUT_OFF_TOPIC: Array<[DraftSetupName, string]> = [
  ['fertAsk', 'sao lá cải ngọt cứ quăn lại hoài vậy'],
  ['duckCard', 'vịt nuôi mấy tháng thì đẻ trứng'],
  ['tomatoCard', 'cuối tuần trời có nắng không em'],
  ['gardenPast', 'rau muống bao nhiêu ngày thì hái được'],
  ['sprayCard', 'thuốc này có hại cho ong không'],
  ['waterFert', 'giá cải ngọt bữa nay sao rồi'],
];

const CONVERSATIONS: Array<Omit<DraftReplyCase, 'id'>> = [
  {
    split: 'dev',
    setup: 'fertAsk',
    turns: [
      { say: 'mai có mưa không nhỉ', draft: 'SAME', answers: true },
      { say: 'phân chuồng', draft: ['fertilizing@Cải ngọt D-1 [Phân chuồng]'] },
      {
        say: 'à năm cân',
        draft: ['fertilizing@Cải ngọt D-1 [Phân chuồng] [5 kg]'],
      },
      {
        say: 'lưu đi',
        draft: ['fertilizing@Cải ngọt D-1 [Phân chuồng] [5 kg]'],
        saved: true,
      },
    ],
  },
  {
    split: 'dev',
    setup: 'waterFert',
    turns: [
      { say: 'à nhầm, hôm qua', draft: 'SAME' },
      {
        say: 'cái thứ hai',
        draft: [WATER, 'fertilizing@Cải ngọt D-1 [Phân NPK]'],
      },
      {
        say: 'bón ba ký thôi',
        draft: [WATER, 'fertilizing@Cải ngọt D-1 [Phân NPK] [3 kg]'],
      },
    ],
  },
  {
    split: 'dev',
    setup: 'waterFert',
    turns: [
      { say: 'hôm qua chứ', draft: 'SAME' },
      {
        say: 'luống cải ngọt',
        draft: [WATER, 'fertilizing@Cải ngọt D-1 [Phân NPK]'],
      },
      {
        say: 'đúng rồi, lưu đi',
        draft: [WATER, 'fertilizing@Cải ngọt D-1 [Phân NPK]'],
        saved: true,
      },
    ],
  },
  {
    split: 'dev',
    setup: 'waterFert',
    turns: [
      { say: 'năm cân chứ', draft: 'SAME' },
      { say: 'luống cải ngọt', draft: [WATER, `${FERT} [5 kg]`] },
      { say: 'lưu đi', draft: [WATER, `${FERT} [5 kg]`], saved: true },
    ],
  },
  {
    split: 'dev',
    setup: 'tomatoAsk',
    turns: [
      {
        say: 'trồng cà chua mùa này có được không',
        draft: 'SAME',
        answers: true,
      },
      { say: 'chắc tầm tuần sau', draft: ['plan Cà chua D+7'] },
      { say: 'hai chục mét', draft: ['plan Cà chua D+7 [20 m²]'] },
    ],
  },
  {
    split: 'holdout',
    setup: 'fertAsk',
    turns: [
      {
        say: 'mưa dầm vậy có nên bón tiếp không',
        draft: 'SAME',
        answers: true,
      },
      { say: 'à phân đạm', draft: ['fertilizing@Cải ngọt D-1 [Phân đạm]'] },
      { say: 'ba ký', draft: ['fertilizing@Cải ngọt D-1 [Phân đạm] [3 kg]'] },
    ],
  },
  {
    split: 'holdout',
    setup: 'sprayWater',
    turns: [
      { say: 'hôm qua chứ', draft: 'SAME' },
      {
        say: 'cái xịt thuốc ấy',
        draft: [
          'pesticide_application@Dưa leo D-1 [AbaGreen]',
          'watering@Cải ngọt D0',
        ],
      },
      {
        say: 'tưới cũng hôm qua luôn',
        draft: [
          'pesticide_application@Dưa leo D-1 [AbaGreen]',
          'watering@Cải ngọt D-1',
        ],
      },
    ],
  },
];

function rows(split: DraftReplyCase['split'], list: Row[]): DraftReplyCase[] {
  return list.map(([setup, say, draft, more], index) => ({
    id: `${split}-${index + 1}`,
    split,
    setup,
    turns: [{ say, draft, ...more }],
  }));
}

function offTopic(
  split: DraftReplyCase['split'],
  list: Array<[DraftSetupName, string]>,
): DraftReplyCase[] {
  return list.map(([setup, say], index) => ({
    id: `${split}-off-${index + 1}`,
    split,
    offTopic: true,
    setup,
    turns: [{ say, draft: 'SAME', answers: true }],
  }));
}

export const DRAFT_REPLY_CASES: DraftReplyCase[] = [
  ...rows('dev', DEV),
  ...offTopic('dev', DEV_OFF_TOPIC),
  ...rows('holdout', HOLDOUT),
  ...offTopic('holdout', HOLDOUT_OFF_TOPIC),
  ...CONVERSATIONS.map((entry, index) => ({
    ...entry,
    id: `${entry.split}-talk-${index + 1}`,
  })),
];
