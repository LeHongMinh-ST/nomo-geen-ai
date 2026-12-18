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
} as const;

export const SEED_CARE_TEMPLATES: SeedCareTemplate[] = [
  {
    id: SEED_CARE_TEMPLATE_IDS.rauCai,
    code: 'care.rau-cai.v1',
    name: 'Rau cải',
    status: 'APPROVED',
    version: 1,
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
        name: 'Chăm sóc',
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
    version: 1,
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
        name: 'Chăm sóc',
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
            offsetDays: 5,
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
];
