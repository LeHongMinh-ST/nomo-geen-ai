import { type Prisma, PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { SEED_CARE_TEMPLATES } from '../src/modules/care-planning/domain/care-template-seed.js';
import { normalizeText } from '../src/shared/utils/text.util.js';

const prisma = new PrismaClient();

const USER_ID = '01900000-0000-7000-8000-000000000103';
const EDITOR_ID = '01900000-0000-7000-8000-000000000101';
const ADMIN_ID = '01900000-0000-7000-8000-000000000102';
const HOUSEHOLD_IDS = {
  USER: '01900000-0000-7000-8000-000000000113',
  EDITOR: '01900000-0000-7000-8000-000000000111',
  ADMIN: '01900000-0000-7000-8000-000000000112',
} as const;
const KNOWLEDGE_CABBAGE_ID = '01900000-0000-7000-8000-000000000201';
const KNOWLEDGE_WATER_ID = '01900000-0000-7000-8000-000000000202';
const PROFILE_PEST_ID = '01900000-0000-7000-8000-000000000301';
const PROFILE_MILDEW_ID = '01900000-0000-7000-8000-000000000302';
const NEWS_ARTICLE_ID = '01900000-0000-7000-8000-000000000401';
const PRODUCT_ABAGREEN_ID = '01900000-0000-7000-8000-000000000601';
const PRODUCT_TOLTRAVET_ID = '01900000-0000-7000-8000-000000000602';
const TARGET_USE_ABAGREEN_CUCUMBER_ID = '01900000-0000-7000-8000-000000000611';
const TARGET_USE_ABAGREEN_CABBAGE_ID = '01900000-0000-7000-8000-000000000612';
const TARGET_USE_TOLTRAVET_MEAT_ID = '01900000-0000-7000-8000-000000000613';
const TARGET_USE_TOLTRAVET_EGG_ID = '01900000-0000-7000-8000-000000000614';
const STANDARDS_VIETGAP_ID = '01900000-0000-7000-8000-000000000701';

const referenceEntries = [
  {
    kind: 'SPECIES' as const,
    code: 'CROP_CABBAGE_SWEET',
    name: 'Cải ngọt',
    aliases: ['cải ngọt', 'cải xanh', 'cải thìa'],
  },
  {
    kind: 'SPECIES' as const,
    code: 'CROP_TOMATO',
    name: 'Cà chua',
    aliases: ['cà chua', 'cà chua bi'],
  },
  {
    kind: 'SPECIES' as const,
    code: 'CROP_WATER_SPINACH',
    name: 'Rau muống',
    aliases: ['rau muống', 'rau muống nước'],
  },
  {
    kind: 'SPECIES' as const,
    code: 'CROP_CUCUMBER',
    name: 'Dưa leo',
    aliases: ['dưa leo', 'dưa chuột'],
  },
  {
    kind: 'SPECIES' as const,
    code: 'CROP_CHILI',
    name: 'Ớt',
    aliases: ['ớt', 'ớt cay'],
  },
  {
    kind: 'SPECIES' as const,
    code: 'CROP_GENERIC_LEAFY',
    name: 'Rau cải',
    aliases: ['rau cải', 'rau xanh'],
    isGeneric: true,
  },
  {
    kind: 'PROVINCE' as const,
    code: '01',
    name: 'Hà Nội',
    metadata: { lat: 21.0278, lon: 105.8342 },
  },
  {
    kind: 'COMMUNE' as const,
    code: '00001',
    name: 'Phúc Xá',
    parentCode: '01',
    metadata: { lat: 21.046, lon: 105.844 },
  },
  {
    kind: 'PROVINCE' as const,
    code: '79',
    name: 'Hồ Chí Minh',
    metadata: { lat: 10.8231, lon: 106.6297 },
  },
  {
    kind: 'COMMUNE' as const,
    code: '26734',
    name: 'Bến Thành',
    parentCode: '79',
    metadata: { lat: 10.7725, lon: 106.698 },
  },
  {
    kind: 'PROVINCE' as const,
    code: '48',
    name: 'Đà Nẵng',
    metadata: { lat: 16.0544, lon: 108.2022 },
  },
  {
    kind: 'COMMUNE' as const,
    code: '20194',
    name: 'Hải Châu',
    parentCode: '48',
    metadata: { lat: 16.047, lon: 108.219 },
  },
  {
    kind: 'PROVINCE' as const,
    code: '92',
    name: 'Cần Thơ',
    metadata: { lat: 10.0452, lon: 105.7469 },
  },
  {
    kind: 'COMMUNE' as const,
    code: '31168',
    name: 'Ninh Kiều',
    parentCode: '92',
    metadata: { lat: 10.033, lon: 105.788 },
  },
];

async function seedStaff(
  id: string,
  loginIdentifier: string,
  role: 'USER' | 'EDITOR' | 'ADMIN',
  displayName: string,
  password: string,
) {
  const passwordHash = await bcrypt.hash(password, 10);
  const account = await prisma.account.upsert({
    where: { loginIdentifier },
    create: {
      id,
      loginIdentifier,
      passwordHash,
      role,
      status: 'ACTIVE',
    },
    update: { passwordHash, role, status: 'ACTIVE' },
  });
  await prisma.household.upsert({
    where: { ownerAccountId: account.id },
    create: {
      id: HOUSEHOLD_IDS[role],
      ownerAccountId: account.id,
      displayName,
      provinceCode: '01',
      communeCode: '00001',
    },
    update: {},
  });
  return account;
}

async function main() {
  await seedStaff(
    USER_ID,
    process.env.SEED_USER_IDENTIFIER ?? '0912345678',
    'USER',
    'Người dùng NomoGreen',
    process.env.SEED_USER_PASSWORD ?? 'NomoGreen@123',
  );
  const editor = await seedStaff(
    EDITOR_ID,
    process.env.SEED_EDITOR_IDENTIFIER ?? 'editor@nomogreen.local',
    'EDITOR',
    'Biên tập NomoGreen',
    process.env.SEED_EDITOR_PASSWORD ?? 'NomoGreen@123',
  );
  const admin = await seedStaff(
    ADMIN_ID,
    process.env.SEED_ADMIN_IDENTIFIER ?? 'admin@nomogreen.local',
    'ADMIN',
    'Quản trị NomoGreen',
    process.env.SEED_ADMIN_PASSWORD ?? 'NomoGreen@123',
  );

  for (const entry of referenceEntries) {
    await prisma.referenceEntry.upsert({
      where: { code: entry.code },
      create: {
        id: crypto.randomUUID(),
        kind: entry.kind,
        code: entry.code,
        name: entry.name,
        normalizedName: normalizeText(entry.name),
        parentCode: entry.parentCode ?? null,
        aliases: entry.aliases ?? [],
        isGeneric: entry.isGeneric ?? false,
        metadata: entry.metadata ?? undefined,
      },
      update: {
        name: entry.name,
        normalizedName: normalizeText(entry.name),
        parentCode: entry.parentCode ?? null,
        aliases: entry.aliases ?? [],
        isGeneric: entry.isGeneric ?? false,
        metadata: entry.metadata ?? undefined,
        status: 'ACTIVE',
      },
    });
  }

  await prisma.knowledgeItem.upsert({
    where: { id: KNOWLEDGE_CABBAGE_ID },
    create: {
      id: KNOWLEDGE_CABBAGE_ID,
      kind: 'PEST_DISEASE',
      title: 'Phòng trừ sâu tơ trên cải ngọt',
      summary:
        'Sâu tơ gây lỗ trên lá cải. Ưu tiên bắt sâu thủ công, vệ sinh đồng ruộng và chỉ dùng biện pháp hóa học khi có hướng dẫn an toàn đầy đủ.',
      content: [
        {
          type: 'paragraph',
          text: 'Kiểm tra mặt dưới lá vào sáng sớm để phát hiện sâu non.',
        },
        {
          type: 'paragraph',
          text: 'Bắt sâu thủ công và thu gom lá bị hại để giảm mật độ sâu.',
        },
        {
          type: 'paragraph',
          text: 'Luân canh cây khác họ và giữ vườn thông thoáng.',
        },
      ],
      scope: { speciesIds: ['CROP_CABBAGE_SWEET'] },
      sources: [
        {
          title: 'Hướng dẫn IPM rau ăn lá',
          publisher: 'Tài liệu nội bộ mẫu MVP',
        },
      ],
      status: 'APPROVED',
      version: 1,
      authorId: editor.id,
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {},
  });

  await prisma.knowledgeItem.upsert({
    where: { id: KNOWLEDGE_WATER_ID },
    create: {
      id: KNOWLEDGE_WATER_ID,
      kind: 'CARE_NOTE',
      title: 'Tưới nước cho rau ăn lá',
      summary:
        'Rau ăn lá cần đất ẩm đều, tưới sáng sớm hoặc chiều mát và tránh đọng nước trên lá.',
      content: [
        {
          type: 'paragraph',
          text: 'Tưới gốc vào sáng sớm để lá khô trước tối.',
        },
        {
          type: 'paragraph',
          text: 'Kiểm tra độ ẩm đất bằng tay trước khi tưới thêm.',
        },
      ],
      scope: { all: true },
      sources: [
        {
          title: 'Kỹ thuật tưới rau an toàn',
          publisher: 'Tài liệu nội bộ mẫu MVP',
        },
      ],
      status: 'APPROVED',
      version: 1,
      authorId: editor.id,
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {},
  });

  await prisma.pestDiseaseProfile.upsert({
    where: { id: PROFILE_PEST_ID },
    create: {
      id: PROFILE_PEST_ID,
      knowledgeItemId: KNOWLEDGE_CABBAGE_ID,
      knowledgeVersion: 1,
      speciesIds: ['CROP_CABBAGE_SWEET'],
      commonName: 'Sâu tơ',
      scientificName: 'Plutella xylostella',
      symptomTags: ['lỗ trên lá', 'sâu xanh', 'phân sâu', 'lá bị ăn'],
      severity: 'MEDIUM',
      spreadRisk: 'HIGH',
      ipmSteps: [
        {
          order: 1,
          kind: 'CULTURAL',
          instruction: 'Luân canh và vệ sinh tàn dư cây.',
        },
        {
          order: 2,
          kind: 'MANUAL',
          instruction: 'Bắt sâu thủ công vào sáng sớm.',
        },
        {
          order: 3,
          kind: 'BIOLOGICAL',
          instruction:
            'Bảo vệ thiên địch và dùng chế phẩm sinh học theo hướng dẫn.',
        },
      ],
      sources: [{ title: 'Hồ sơ sâu tơ mẫu MVP' }],
      scope: { speciesIds: ['CROP_CABBAGE_SWEET'] },
      status: 'APPROVED',
      version: 1,
      authorId: editor.id,
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {
      knowledgeItemId: KNOWLEDGE_CABBAGE_ID,
      knowledgeVersion: 1,
    },
  });

  await prisma.pestDiseaseProfile.upsert({
    where: { id: PROFILE_MILDEW_ID },
    create: {
      id: PROFILE_MILDEW_ID,
      speciesIds: ['CROP_TOMATO', 'CROP_CUCUMBER'],
      commonName: 'Bệnh sương mai',
      scientificName: 'Pseudoperonospora cubensis',
      symptomTags: ['đốm vàng', 'lá đốm vàng', 'nấm mốc'],
      severity: 'HIGH',
      spreadRisk: 'HIGH',
      ipmSteps: [
        {
          order: 1,
          kind: 'CULTURAL',
          instruction: 'Tỉa lá già, giảm mật độ để thông thoáng.',
        },
        {
          order: 2,
          kind: 'MANUAL',
          instruction: 'Loại bỏ lá bệnh nặng khỏi ruộng.',
        },
      ],
      sources: [{ title: 'Hồ sơ sương mai mẫu MVP' }],
      scope: { speciesIds: ['CROP_TOMATO', 'CROP_CUCUMBER'] },
      status: 'APPROVED',
      version: 1,
      authorId: editor.id,
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {},
  });

  const now = new Date();
  const demoSnapshotValidUntil = new Date(now.getTime() + 6 * 60 * 60 * 1000);
  const demoSnapshotLocations = [
    {
      id: '01900000-0000-7000-8000-000000000501',
      provinceCode: '01',
      communeCode: '00001',
      current: {
        temperature_2m: 24.5,
        relative_humidity_2m: 78,
        precipitation: 0.2,
        wind_speed_10m: 6.1,
      },
    },
    {
      id: '01900000-0000-7000-8000-000000000502',
      provinceCode: '79',
      communeCode: '26734',
      current: {
        temperature_2m: 30.1,
        relative_humidity_2m: 72,
        precipitation: 0,
        wind_speed_10m: 5.4,
      },
    },
    {
      id: '01900000-0000-7000-8000-000000000503',
      provinceCode: '48',
      communeCode: '20194',
      current: {
        temperature_2m: 26.8,
        relative_humidity_2m: 80,
        precipitation: 0.6,
        wind_speed_10m: 7.2,
      },
    },
    {
      id: '01900000-0000-7000-8000-000000000504',
      provinceCode: '92',
      communeCode: '31168',
      current: {
        temperature_2m: 29.4,
        relative_humidity_2m: 76,
        precipitation: 0,
        wind_speed_10m: 5.8,
      },
    },
  ];
  for (const location of demoSnapshotLocations) {
    await prisma.weatherSnapshot.upsert({
      where: { id: location.id },
      create: {
        id: location.id,
        provinceCode: location.provinceCode,
        communeCode: location.communeCode,
        observedAt: now,
        validFrom: now,
        validUntil: demoSnapshotValidUntil,
        current: location.current,
        hourly: [],
        daily: [],
        source: 'seed-demo',
        fetchedAt: now,
      },
      update: {
        observedAt: now,
        validFrom: now,
        validUntil: demoSnapshotValidUntil,
        current: location.current,
        source: 'seed-demo',
        fetchedAt: now,
      },
    });
  }
  const demoAlertValidFrom = new Date(
    Math.floor(now.getTime() / 86_400_000) * 86_400_000,
  );
  await prisma.weatherAlert.upsert({
    where: {
      source_externalAlertId_validFrom: {
        source: 'seed-demo',
        externalAlertId: 'demo-heavy-rain-01',
        validFrom: demoAlertValidFrom,
      },
    },
    create: {
      id: '01900000-0000-7000-8000-000000000511',
      provinceCodes: ['01'],
      communeCodes: ['00001'],
      type: 'HEAVY_RAIN',
      severity: 'WARNING',
      title: 'Mưa lớn tại Hà Nội',
      message:
        'Dự báo mưa lớn trong 24 giờ tới. Kiểm tra rãnh thoát nước và che luống rau non.',
      validFrom: demoAlertValidFrom,
      validTo: new Date(demoAlertValidFrom.getTime() + 2 * 86_400_000),
      source: 'seed-demo',
      externalAlertId: 'demo-heavy-rain-01',
      status: 'ACTIVE',
    },
    update: {
      validTo: new Date(demoAlertValidFrom.getTime() + 2 * 86_400_000),
      status: 'ACTIVE',
    },
  });

  await prisma.product.upsert({
    where: { id: PRODUCT_ABAGREEN_ID },
    create: {
      id: PRODUCT_ABAGREEN_ID,
      productKey: 'ABAGREEN_3_6EC',
      version: 1,
      name: 'AbaGreen 3.6EC',
      activeIngredient: 'Abamectin 3.6%',
      productGroup: 'THUOC_BVTV',
      manufacturer: 'Dữ liệu mẫu MVP',
      sources: [
        {
          title: 'Nhãn sản phẩm mẫu nội bộ MVP',
          publisher: 'NomoGreen',
        },
      ],
      status: 'APPROVED',
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {
      name: 'AbaGreen 3.6EC',
      activeIngredient: 'Abamectin 3.6%',
      status: 'APPROVED',
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
  });

  await prisma.product.upsert({
    where: { id: PRODUCT_TOLTRAVET_ID },
    create: {
      id: PRODUCT_TOLTRAVET_ID,
      productKey: 'TOLTRAVET_5',
      version: 1,
      name: 'ToltraVet 5%',
      activeIngredient: 'Toltrazuril 25 mg/ml',
      productGroup: 'THUOC_THU_Y',
      manufacturer: 'Dữ liệu mẫu MVP',
      sources: [
        {
          title: 'Nhãn sản phẩm thú y mẫu nội bộ MVP',
          publisher: 'NomoGreen',
        },
      ],
      status: 'APPROVED',
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {
      name: 'ToltraVet 5%',
      activeIngredient: 'Toltrazuril 25 mg/ml',
      status: 'APPROVED',
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
  });

  const targetUses = [
    {
      id: TARGET_USE_ABAGREEN_CUCUMBER_ID,
      productId: PRODUCT_ABAGREEN_ID,
      speciesId: 'CROP_CUCUMBER',
      targetLabel: 'Dưa leo',
      targetPest: 'Sâu hại trên dưa leo',
      outputType: 'PRODUCE' as const,
      withholdDays: 6,
      contraindicated: false,
      note: 'Thời gian cách ly theo nhãn mẫu đã duyệt.',
    },
    {
      id: TARGET_USE_ABAGREEN_CABBAGE_ID,
      productId: PRODUCT_ABAGREEN_ID,
      speciesId: 'CROP_CABBAGE_SWEET',
      targetLabel: 'Cải ngọt',
      targetPest: 'Sâu tơ trên rau ăn lá',
      outputType: 'PRODUCE' as const,
      withholdDays: 7,
      contraindicated: false,
      note: 'Thời gian cách ly theo nhãn mẫu đã duyệt.',
    },
    {
      id: TARGET_USE_TOLTRAVET_MEAT_ID,
      productId: PRODUCT_TOLTRAVET_ID,
      speciesId: null,
      targetLabel: 'Gia cầm/lợn lấy thịt',
      outputType: 'MEAT' as const,
      withholdDays: 14,
      contraindicated: false,
      note: 'Thời gian ngưng thuốc theo nhãn mẫu đã duyệt.',
    },
    {
      id: TARGET_USE_TOLTRAVET_EGG_ID,
      productId: PRODUCT_TOLTRAVET_ID,
      speciesId: null,
      targetLabel: 'Gà đang đẻ',
      outputType: 'EGG' as const,
      withholdDays: null,
      contraindicated: true,
      note: 'Không dùng cho gà đang đẻ trứng.',
    },
  ];
  for (const use of targetUses) {
    await prisma.productTargetUse.upsert({
      where: { id: use.id },
      create: use,
      update: use,
    });
  }

  await prisma.standardsCriteria.upsert({
    where: { id: STANDARDS_VIETGAP_ID },
    create: {
      id: STANDARDS_VIETGAP_ID,
      key: 'VIETGAP_INTERNAL',
      version: 1,
      title: 'Checklist VietGAP nội bộ (tham khảo)',
      description:
        'Bộ tiêu chí nội bộ tối thiểu để tự rà soát hồ sơ sản xuất. Kết quả chỉ mang tính tham khảo, không phải chứng nhận.',
      requires: [
        {
          key: 'PRODUCTION_SITE',
          title: 'Có hồ sơ khu vực sản xuất',
          description: 'Đơn vị sản xuất gắn với khu vực/trang trại đã ghi.',
          ruleType: 'SITE_RECORD',
        },
        {
          key: 'JOURNAL',
          title: 'Có nhật ký sản xuất trong vụ',
          description:
            'Có ít nhất một sự kiện nhật ký cho phạm vi đang kiểm tra.',
          ruleType: 'JOURNAL_EVENT',
        },
        {
          key: 'INPUT_SAFETY',
          title: 'Vật tư hóa chất có kiểm tra an toàn',
          description: 'Mọi lần bón/phun đã ghi đều có SafetyCheck tương ứng.',
          ruleType: 'INPUT_SAFETY',
        },
        {
          key: 'HARVEST_WITHHOLD',
          title: 'Không còn thời gian cách ly hiệu lực',
          description:
            'Không có SafetyWindow đang còn hiệu lực tại thời điểm kiểm tra.',
          ruleType: 'NO_ACTIVE_WITHHOLD',
        },
      ],
      sources: [
        {
          title: 'Bộ tiêu chí VietGAP nội bộ mẫu MVP',
          publisher: 'NomoGreen',
        },
      ],
      status: 'APPROVED',
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {
      title: 'Checklist VietGAP nội bộ (tham khảo)',
      description:
        'Bộ tiêu chí nội bộ tối thiểu để tự rà soát hồ sơ sản xuất. Kết quả chỉ mang tính tham khảo, không phải chứng nhận.',
      requires: [
        {
          key: 'PRODUCTION_SITE',
          title: 'Có hồ sơ khu vực sản xuất',
          description: 'Đơn vị sản xuất gắn với khu vực/trang trại đã ghi.',
          ruleType: 'SITE_RECORD',
        },
        {
          key: 'JOURNAL',
          title: 'Có nhật ký sản xuất trong vụ',
          description:
            'Có ít nhất một sự kiện nhật ký cho phạm vi đang kiểm tra.',
          ruleType: 'JOURNAL_EVENT',
        },
        {
          key: 'INPUT_SAFETY',
          title: 'Vật tư hóa chất có kiểm tra an toàn',
          description: 'Mọi lần bón/phun đã ghi đều có SafetyCheck tương ứng.',
          ruleType: 'INPUT_SAFETY',
        },
        {
          key: 'HARVEST_WITHHOLD',
          title: 'Không còn thời gian cách ly hiệu lực',
          description:
            'Không có SafetyWindow đang còn hiệu lực tại thời điểm kiểm tra.',
          ruleType: 'NO_ACTIVE_WITHHOLD',
        },
      ],
      sources: [
        {
          title: 'Bộ tiêu chí VietGAP nội bộ mẫu MVP',
          publisher: 'NomoGreen',
        },
      ],
      status: 'APPROVED',
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
  });

  await prisma.newsArticle.upsert({
    where: { slug: 'du-bao-mua-lon-mien-bac' },
    create: {
      id: NEWS_ARTICLE_ID,
      slug: 'du-bao-mua-lon-mien-bac',
      title: 'Dự báo mưa lớn tại miền Bắc',
      summary:
        'Theo dõi dự báo mưa lớn và chuẩn bị thoát nước cho vườn rau trong 24 giờ tới.',
      bodyBlocks: [
        {
          type: 'paragraph',
          text: 'Nông hộ cần kiểm tra rãnh thoát nước trước mưa lớn.',
        },
        {
          type: 'paragraph',
          text: 'Che phủ luống rau non và thu hoạch sớm rau đến kỳ.',
        },
      ],
      category: 'THOI_TIET',
      tags: ['mưa lớn', 'miền Bắc'],
      regionCodes: ['01'],
      sources: [{ title: 'Bản tin thời tiết mẫu MVP', publisher: 'NomoGreen' }],
      author: 'Biên tập NomoGreen',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      createdBy: editor.id,
    },
    update: {},
  });

  for (const template of SEED_CARE_TEMPLATES) {
    await prisma.careTemplate.upsert({
      where: { id: template.id },
      create: {
        id: template.id,
        code: template.code,
        name: template.name,
        status: template.status,
        version: template.version,
        scope: template.scope,
        stages: template.stages as unknown as Prisma.InputJsonValue,
        approvedBy: admin.id,
        approvedAt: new Date(),
      },
      update: {
        name: template.name,
        status: template.status,
        version: template.version,
        scope: template.scope,
        stages: template.stages as unknown as Prisma.InputJsonValue,
      },
    });
  }

  console.log('Seed MVP-1 hoàn tất.');
}

await main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
