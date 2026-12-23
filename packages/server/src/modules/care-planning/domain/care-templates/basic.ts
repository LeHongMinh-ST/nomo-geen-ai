import type { ProductionDomain } from '@prisma/client';
import {
  book,
  PEST_NOTE,
  type SeedCareTemplate,
  TBKT_RAU,
  task,
  template,
  templateId,
} from './template.js';

const basisFor = (missing: string) =>
  `Đây là lịch cơ bản cho 60 ngày tới, chưa phải quy trình riêng cho loài này. Lịch chưa có ${missing}; bạn hỏi cán bộ kỹ thuật về các việc đó. Hết 60 ngày bạn nhờ em lập lịch tiếp.`;

/**
 * The daily round every keeper does, for a species or purpose with no schedule
 * of its own. Nothing with a dose, a withdrawal time or a date that depends on
 * the species belongs here.
 */
const basic = (
  seed: Pick<SeedCareTemplate, 'id' | 'code' | 'name' | 'stages'> & {
    domain: ProductionDomain;
    /** Kept so differently that even the daily round would be wrong. */
    excludeLabels: string[];
    basis: string;
    sources: string[];
  },
): SeedCareTemplate => {
  const built = template({ ...seed, speciesIds: [], speciesLabels: [] });
  return { ...built, scope: { ...built.scope, basic: true } };
};

export const BASIC_TEMPLATES: SeedCareTemplate[] = [
  basic({
    id: templateId(534),
    code: 'care.co-ban-cay-trong.v1',
    name: 'Lịch cơ bản cho cây trồng',
    domain: 'CROP',
    excludeLabels: ['nấm', 'mộc nhĩ', 'rong', 'tảo'],
    basis: basisFor('ngày bón phân, phun thuốc và thu hoạch'),
    sources: [TBKT_RAU],
    stages: [
      {
        name: 'Chăm sóc thường xuyên',
        tasks: [
          task(
            'watering',
            [0, 2, 58],
            'Xem độ ẩm đất, tưới nếu khô',
            'Bóp thử đất quanh gốc, ruộng thì xem mực nước. Đất còn ẩm hoặc vừa mưa thì bỏ qua; mưa lớn thì tháo nước.',
          ),
          task('check', [3, 7, 59], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task(
            'weeding',
            [5, 14, 47],
            'Làm cỏ, dọn lá bệnh',
            'Nhổ cỏ quanh gốc, gom lá và cành bệnh ra khỏi vườn, khơi rãnh thoát nước.',
          ),
        ],
      },
    ],
  }),
  basic({
    id: templateId(535),
    code: 'care.co-ban-vat-nuoi.v1',
    name: 'Lịch cơ bản cho vật nuôi',
    domain: 'LIVESTOCK',
    excludeLabels: [
      'ong',
      'tằm',
      'yến',
      'dế',
      'trùn',
      'giun',
      'ruồi',
      'sâu',
      'bọ cạp',
      'rắn',
      'trăn',
      'cá sấu',
    ],
    basis: basisFor('ngày tiêm phòng, tẩy giun và ngày bán'),
    sources: [
      book('Chăn nuôi gia cầm bảo đảm an toàn sinh học', 288),
      book('Khởi nghiệp với nghề chăn nuôi gia súc', 675),
    ],
    stages: [
      {
        name: 'Chăm sóc thường xuyên',
        tasks: [
          task(
            'feeding',
            [0, 1, 59],
            'Cho ăn, thay nước, xem đàn',
            'Bỏ thức ăn thừa, mốc; nước sạch luôn có sẵn. Con ủ rũ, bỏ ăn hoặc tiêu chảy thì tách riêng và gọi thú y.',
            '06:30',
          ),
          task(
            'check',
            1,
            'Hỏi thú y lịch tiêm phòng, tẩy giun',
            'Hỏi rõ các mũi cần tiêm, ngày tiêm và thời gian ngưng thuốc cho đúng loài và tuổi.',
          ),
          task(
            'check',
            [3, 3, 57],
            'Dọn chuồng, rửa máng',
            'Giữ nền khô, thoáng; mỗi tuần sát trùng chuồng và xung quanh một lần.',
          ),
        ],
      },
    ],
  }),
  basic({
    id: templateId(536),
    code: 'care.co-ban-thuy-san.v1',
    name: 'Lịch cơ bản cho thủy sản',
    domain: 'AQUA',
    excludeLabels: [
      'ngao',
      'nghêu',
      'hàu',
      'sò',
      'vẹm',
      'trai',
      'hến',
      'rong',
      'tảo',
    ],
    basis: basisFor('lượng thức ăn, thuốc và ngày thu hoạch'),
    sources: [book('Hướng dẫn kỹ thuật nuôi cá nước ngọt', 165)],
    stages: [
      {
        name: 'Chăm sóc thường xuyên',
        tasks: [
          task(
            'feeding',
            [0, 1, 59],
            'Cho ăn sáng và chiều mát, xem ao',
            'Cho ăn đúng giờ, đúng chỗ; còn thừa thì giảm. Sáng sớm xem nổi đầu, màu nước, bờ ao và cống.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [3, 4, 59],
            'Kiểm tra nước ao',
            'Xem màu, mùi và độ trong; đo pH và oxy nếu có dụng cụ. Nước bẩn thì thay bớt từ từ.',
          ),
          task(
            'weighing',
            [14, 14, 56],
            'Bắt mẫu, cân thử',
            'Cân một số con để chỉnh thức ăn; xem có vết loét, ký sinh không.',
          ),
        ],
      },
    ],
  }),
];
