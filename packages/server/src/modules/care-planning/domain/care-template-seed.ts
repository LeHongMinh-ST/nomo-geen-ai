import type { ProductionDomain } from '@prisma/client';

export interface SeedCareTemplateTask {
  taskType: string;
  offsetDays: number;
  title: string;
  dueTime?: string;
  safetyRequired: boolean;
  instructions: string;
}

export interface SeedCareTemplateStage {
  name: string;
  tasks: SeedCareTemplateTask[];
}

export interface SeedCareTemplate {
  id: string;
  code: string;
  name: string;
  status: 'APPROVED';
  version: number;
  domain: ProductionDomain;
  scope: {
    speciesIds: string[];
    speciesLabels: string[];
    regionCodes: string[];
    seasons: string[];
  };
  stages: SeedCareTemplateStage[];
}

export const SEED_CARE_TEMPLATE_IDS = {
  rauCai: '01900000-0000-7000-8000-000000000501',
  rauMuong: '01900000-0000-7000-8000-000000000502',
  gaThit: '01900000-0000-7000-8000-000000000503',
  caNuocNgot: '01900000-0000-7000-8000-000000000504',
} as const;

export const SEED_CARE_TEMPLATES: SeedCareTemplate[] = [
  {
    id: SEED_CARE_TEMPLATE_IDS.rauCai,
    code: 'care.rau-cai.v1',
    name: 'Rau cải',
    status: 'APPROVED',
    version: 2,
    domain: 'CROP',
    scope: {
      speciesIds: ['CROP_CABBAGE_SWEET', 'CROP_GENERIC_LEAFY'],
      speciesLabels: ['cải ngọt', 'cải xanh', 'cải thìa', 'rau cải'],
      regionCodes: [],
      seasons: [],
    },
    stages: [
      {
        name: 'Gieo trồng',
        tasks: [
          {
            taskType: 'planting',
            offsetDays: 0,
            title: 'Gieo hạt / trồng cây con',
            instructions: 'Kiểm tra đất ẩm, gieo hoặc trồng đúng mật độ.',
            safetyRequired: false,
          },
          {
            taskType: 'watering',
            offsetDays: 0,
            dueTime: '07:00',
            title: 'Tưới nước lần đầu',
            instructions: 'Tưới nhẹ để cây bén rễ.',
            safetyRequired: false,
          },
          {
            taskType: 'check',
            offsetDays: 1,
            dueTime: '07:00',
            title: 'Kiểm tra cây sau trồng',
            instructions: 'Quan sát lá non và cây héo để trồng dặm.',
            safetyRequired: false,
          },
          {
            taskType: 'watering',
            offsetDays: 1,
            dueTime: '07:00',
            title: 'Tưới nước buổi sáng',
            instructions: 'Tưới đều mặt luống.',
            safetyRequired: false,
          },
        ],
      },
      {
        name: 'Nảy mầm',
        tasks: [
          {
            taskType: 'watering',
            offsetDays: 3,
            dueTime: '07:00',
            title: 'Tưới nước',
            instructions: 'Kiểm tra độ ẩm trước khi tưới.',
            safetyRequired: false,
          },
          {
            taskType: 'check',
            offsetDays: 3,
            dueTime: '07:00',
            title: 'Kiểm tra độ ẩm đất',
            instructions:
              'Bóp thử đất ở mặt luống: đất vừa ẩm, không khô nứt, không đọng nước.',
            safetyRequired: false,
          },
          {
            taskType: 'check',
            offsetDays: 7,
            dueTime: '07:00',
            title: 'Kiểm tra nảy mầm',
            instructions: 'Xem hạt mọc đều chưa; chỗ mọc thưa thì gieo dặm.',
            safetyRequired: false,
          },
        ],
      },
      {
        name: 'Chăm sóc',
        tasks: [
          {
            taskType: 'check',
            offsetDays: 7,
            dueTime: '07:00',
            title: 'Kiểm tra sâu bệnh',
            instructions: 'Ghi nhận sâu bệnh nếu có, ưu tiên bắt thủ công.',
            safetyRequired: false,
          },
          {
            taskType: 'fertilize',
            offsetDays: 7,
            dueTime: '06:30',
            title: 'Bón phân đợt 1',
            instructions:
              'Chỉ thực hiện qua luồng an toàn; ghi nhận vật tư và thời gian cách ly.',
            safetyRequired: true,
          },
          {
            taskType: 'spray',
            offsetDays: 14,
            dueTime: '06:30',
            title: 'Phun phòng sâu bệnh',
            instructions:
              'Cần đánh giá an toàn trước khi phun; không ghi chung luồng chăm sóc thường.',
            safetyRequired: true,
          },
          {
            taskType: 'check',
            offsetDays: 21,
            dueTime: '07:00',
            title: 'Kiểm tra trước thu hoạch',
            instructions:
              'Kiểm tra lá, sâu bệnh và thời gian cách ly nếu đã dùng sản phẩm.',
            safetyRequired: false,
          },
          {
            taskType: 'harvest',
            offsetDays: 30,
            dueTime: '06:30',
            title: 'Thu hoạch rau cải',
            instructions:
              'Cần xác nhận an toàn trước khi thu hoạch và sử dụng.',
            safetyRequired: true,
          },
        ],
      },
    ],
  },
  {
    id: SEED_CARE_TEMPLATE_IDS.rauMuong,
    code: 'care.rau-muong.v1',
    name: 'Rau muống',
    status: 'APPROVED',
    version: 2,
    domain: 'CROP',
    scope: {
      speciesIds: ['CROP_WATER_SPINACH'],
      speciesLabels: ['rau muống', 'rau muống nước'],
      regionCodes: [],
      seasons: [],
    },
    stages: [
      {
        name: 'Gieo trồng',
        tasks: [
          {
            taskType: 'planting',
            offsetDays: 0,
            title: 'Gieo hạt / trồng hom rau muống',
            instructions: 'Giữ mặt luống ẩm, gieo hoặc trồng hom cách đều.',
            safetyRequired: false,
          },
          {
            taskType: 'watering',
            offsetDays: 0,
            dueTime: '07:00',
            title: 'Tưới nước lần đầu',
            instructions: 'Tưới đẫm mặt luống cho hom bén rễ.',
            safetyRequired: false,
          },
          {
            taskType: 'check',
            offsetDays: 1,
            dueTime: '07:00',
            title: 'Kiểm tra độ ẩm luống',
            instructions: 'Bổ sung hom héo và giữ ẩm đều.',
            safetyRequired: false,
          },
        ],
      },
      {
        name: 'Nảy mầm',
        tasks: [
          {
            taskType: 'watering',
            offsetDays: 3,
            dueTime: '07:00',
            title: 'Tưới nước',
            instructions: 'Tưới đều, tránh để luống úng.',
            safetyRequired: false,
          },
          {
            taskType: 'check',
            offsetDays: 3,
            dueTime: '07:00',
            title: 'Kiểm tra độ ẩm đất',
            instructions:
              'Bóp thử đất ở mặt luống: đất vừa ẩm, không khô nứt, không đọng nước.',
            safetyRequired: false,
          },
          {
            taskType: 'check',
            offsetDays: 7,
            dueTime: '07:00',
            title: 'Kiểm tra nảy mầm / bén rễ',
            instructions:
              'Xem hạt nảy mầm hoặc hom bén rễ chưa; chỗ thưa thì dặm lại.',
            safetyRequired: false,
          },
        ],
      },
      {
        name: 'Chăm sóc',
        tasks: [
          {
            taskType: 'check',
            offsetDays: 7,
            dueTime: '07:00',
            title: 'Kiểm tra sâu bệnh',
            instructions: 'Kiểm tra mặt dưới lá và ngọn non.',
            safetyRequired: false,
          },
          {
            taskType: 'fertilize',
            offsetDays: 7,
            dueTime: '06:30',
            title: 'Bón phân đợt 1',
            instructions:
              'Chỉ thực hiện qua luồng an toàn; ghi nhận vật tư và thời gian cách ly.',
            safetyRequired: true,
          },
          {
            taskType: 'watering',
            offsetDays: 10,
            dueTime: '07:00',
            title: 'Tưới nước giữ ẩm',
            instructions: 'Duy trì độ ẩm mặt luống.',
            safetyRequired: false,
          },
          {
            taskType: 'spray',
            offsetDays: 14,
            dueTime: '06:30',
            title: 'Phun phòng sâu bệnh',
            instructions:
              'Cần đánh giá an toàn trước khi phun; không ghi chung luồng chăm sóc thường.',
            safetyRequired: true,
          },
          {
            taskType: 'check',
            offsetDays: 17,
            dueTime: '07:00',
            title: 'Kiểm tra trước thu hoạch',
            instructions:
              'Kiểm tra thời gian cách ly nếu đã dùng sản phẩm bảo vệ thực vật.',
            safetyRequired: false,
          },
          {
            taskType: 'harvest',
            offsetDays: 21,
            dueTime: '06:30',
            title: 'Thu hoạch rau muống',
            instructions:
              'Cần xác nhận an toàn trước khi thu hoạch và sử dụng.',
            safetyRequired: true,
          },
        ],
      },
    ],
  },
  {
    id: SEED_CARE_TEMPLATE_IDS.gaThit,
    code: 'care.ga-thit.v1',
    name: 'Gà thịt',
    status: 'APPROVED',
    version: 1,
    domain: 'LIVESTOCK',
    scope: {
      speciesIds: ['LIVESTOCK_CHICKEN', 'LIVESTOCK_DUCK'],
      speciesLabels: ['gà', 'vịt', 'gà thịt', 'vịt thịt'],
      regionCodes: [],
      seasons: [],
    },
    stages: [
      {
        name: 'Nuôi úm',
        tasks: [
          {
            taskType: 'feeding',
            offsetDays: 0,
            dueTime: '06:30',
            title: 'Cho ăn và uống nước lần đầu',
            instructions:
              'Cho gà/vịt ăn thức ăn khởi đầu và uống nước sạch theo nhu cầu.',
            safetyRequired: false,
          },
          {
            taskType: 'check',
            offsetDays: 1,
            dueTime: '07:00',
            title: 'Kiểm tra sức khỏe đàn',
            instructions:
              'Quan sát dáng đứng, phân, mức ăn uống; ghi nhận bất thường.',
            safetyRequired: false,
          },
          {
            taskType: 'vaccination',
            offsetDays: 7,
            dueTime: '07:00',
            title: 'Tiêm phòng theo lịch',
            instructions:
              'Chỉ thực hiện qua luồng an toàn: ghi nhận vắc-xin đã dùng và thời gian ngưng thuốc nếu có.',
            safetyRequired: true,
          },
        ],
      },
      {
        name: 'Chăm sóc và xuất chuồng',
        tasks: [
          {
            taskType: 'feeding',
            offsetDays: 14,
            dueTime: '06:30',
            title: 'Cho ăn giai đoạn sinh trưởng',
            instructions:
              'Tăng lượng thức ăn theo ngày tuổi và theo dõi mức tiêu thụ.',
            safetyRequired: false,
          },
          {
            taskType: 'weighing',
            offsetDays: 21,
            dueTime: '07:00',
            title: 'Cân mẫu đàn',
            instructions: 'Cân một số cá thể đại diện để theo dõi tăng trọng.',
            safetyRequired: false,
          },
          {
            taskType: 'harvest',
            offsetDays: 35,
            dueTime: '06:30',
            title: 'Xuất chuồng',
            instructions:
              'Kiểm tra thời gian ngưng thuốc trước khi xuất chuồng hoặc giết mổ.',
            safetyRequired: true,
          },
        ],
      },
    ],
  },
  {
    id: SEED_CARE_TEMPLATE_IDS.caNuocNgot,
    code: 'care.ca-nuoc-ngot.v1',
    name: 'Cá nước ngọt',
    status: 'APPROVED',
    version: 1,
    domain: 'AQUA',
    scope: {
      speciesIds: ['AQUA_TILAPIA', 'AQUA_CARP', 'AQUA_SHRIMP'],
      speciesLabels: ['cá rô phi', 'cá chép', 'tôm', 'tôm sú'],
      regionCodes: [],
      seasons: [],
    },
    stages: [
      {
        name: 'Thả giống',
        tasks: [
          {
            taskType: 'watering',
            offsetDays: 0,
            dueTime: '06:30',
            title: 'Kiểm tra nước trước khi thả giống',
            instructions:
              'Ghi nhận nhiệt độ, màu nước và mức oxy trước khi thả.',
            safetyRequired: false,
          },
          {
            taskType: 'feeding',
            offsetDays: 0,
            dueTime: '07:00',
            title: 'Cho ăn lần đầu',
            instructions: 'Cho ăn lượng nhỏ, quan sát phản ứng bắt mồi.',
            safetyRequired: false,
          },
          {
            taskType: 'water_quality_check',
            offsetDays: 1,
            dueTime: '06:30',
            title: 'Kiểm tra chất lượng nước',
            instructions:
              'Kiểm tra oxy, pH và màu nước ao; ghi nhận nếu bất thường.',
            safetyRequired: false,
          },
        ],
      },
      {
        name: 'Nuôi thương phẩm',
        tasks: [
          {
            taskType: 'feeding',
            offsetDays: 7,
            dueTime: '06:30',
            title: 'Cho ăn theo cữ',
            instructions: 'Chia nhiều cữ, điều chỉnh theo mức ăn còn dư.',
            safetyRequired: false,
          },
          {
            taskType: 'water_quality_check',
            offsetDays: 14,
            dueTime: '06:30',
            title: 'Theo dõi chất lượng nước định kỳ',
            instructions: 'Ghi nhận oxy, pH và thay nước khi cần.',
            safetyRequired: false,
          },
          {
            taskType: 'harvest',
            offsetDays: 60,
            dueTime: '06:30',
            title: 'Thu hoạch',
            instructions:
              'Kiểm tra thời gian cách ly trước khi thu hoạch và vận chuyển.',
            safetyRequired: true,
          },
        ],
      },
    ],
  },
];
