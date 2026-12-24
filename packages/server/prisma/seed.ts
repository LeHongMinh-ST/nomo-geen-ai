import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { seedMasterData } from './master-data.js';

const prisma = new PrismaClient();

const USER_ID = '01900000-0000-7000-8000-000000000103';
const EDITOR_ID = '01900000-0000-7000-8000-000000000101';
const ADMIN_ID = '01900000-0000-7000-8000-000000000102';
const USER_HOUSEHOLD_ID = '01900000-0000-7000-8000-000000000113';
const SAMPLE_PASSWORD = 'NomoGreen@123';
const KNOWLEDGE_CABBAGE_ID = '01900000-0000-7000-8000-000000000201';
const KNOWLEDGE_WATER_ID = '01900000-0000-7000-8000-000000000202';
const KNOWLEDGE_LEAF_SPOT_ID = '01900000-0000-7000-8000-000000000203';
const KNOWLEDGE_ANTHRACNOSE_ID = '01900000-0000-7000-8000-000000000204';
const PROFILE_PEST_ID = '01900000-0000-7000-8000-000000000301';
const PROFILE_MILDEW_ID = '01900000-0000-7000-8000-000000000302';
const PROFILE_NEWCASTLE_ID = '01900000-0000-7000-8000-000000000303';
const PROFILE_WHITE_SPOT_ID = '01900000-0000-7000-8000-000000000304';
const PROFILE_LEAF_SPOT_ID = '01900000-0000-7000-8000-000000000305';
const PROFILE_ANTHRACNOSE_ID = '01900000-0000-7000-8000-000000000306';
const NEWS_ARTICLE_ID = '01900000-0000-7000-8000-000000000401';
const PRODUCT_ABAGREEN_ID = '01900000-0000-7000-8000-000000000601';
const PRODUCT_TOLTRAVET_ID = '01900000-0000-7000-8000-000000000602';
const TARGET_USE_ABAGREEN_CUCUMBER_ID = '01900000-0000-7000-8000-000000000611';
const TARGET_USE_ABAGREEN_CABBAGE_ID = '01900000-0000-7000-8000-000000000612';
const TARGET_USE_TOLTRAVET_MEAT_ID = '01900000-0000-7000-8000-000000000613';
const TARGET_USE_TOLTRAVET_EGG_ID = '01900000-0000-7000-8000-000000000614';
const TARGET_USE_TOLTRAVET_AQUA_ID = '01900000-0000-7000-8000-000000000615';
const STANDARDS_VIETGAP_ID = '01900000-0000-7000-8000-000000000701';
const STANDARDS_LIVESTOCK_ID = '01900000-0000-7000-8000-000000000702';
const STANDARDS_AQUA_ID = '01900000-0000-7000-8000-000000000703';

function assertProductionSeedPasswords(): void {
  if (process.env.NODE_ENV !== 'production') return;
  const required = [
    ['SEED_USER_PASSWORD', 'mật khẩu người dùng'],
    ['SEED_EDITOR_PASSWORD', 'mật khẩu biên tập viên'],
    ['SEED_ADMIN_PASSWORD', 'mật khẩu quản trị'],
  ] as const;
  for (const [key, label] of required) {
    const value = process.env[key];
    if (!value || value.length < 12 || value === SAMPLE_PASSWORD) {
      throw new Error(
        `${key} (${label}) phải được đặt, dài ít nhất 12 ký tự và khác mật khẩu mẫu trước khi seed production.`,
      );
    }
  }
}

async function seedUserAccount(
  id: string,
  loginIdentifier: string,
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
      role: 'USER',
      status: 'ACTIVE',
    },
    update: { passwordHash, role: 'USER', status: 'ACTIVE' },
  });
  await prisma.household.upsert({
    where: { ownerAccountId: account.id },
    create: {
      id: USER_HOUSEHOLD_ID,
      ownerAccountId: account.id,
      displayName,
      provinceCode: '01',
      communeCode: '00004',
    },
    update: {},
  });
  return account;
}

async function seedAdminStaff(
  id: string,
  email: string,
  role: 'EDITOR' | 'ADMIN',
  displayName: string,
  password: string,
) {
  const passwordHash = await bcrypt.hash(password, 10);
  return prisma.adminUser.upsert({
    where: { email },
    create: {
      id,
      email,
      passwordHash,
      displayName,
      role,
      isActive: true,
    },
    update: { passwordHash, role, isActive: true },
  });
}

async function main() {
  assertProductionSeedPasswords();
  await seedUserAccount(
    USER_ID,
    process.env.SEED_USER_IDENTIFIER ?? '0912345678',
    'Người dùng NomoGreen',
    process.env.SEED_USER_PASSWORD ?? SAMPLE_PASSWORD,
  );
  const editor = await seedAdminStaff(
    EDITOR_ID,
    process.env.SEED_EDITOR_IDENTIFIER ?? 'editor@nomogreen.local',
    'EDITOR',
    'Biên tập NomoGreen',
    process.env.SEED_EDITOR_PASSWORD ?? SAMPLE_PASSWORD,
  );
  const admin = await seedAdminStaff(
    ADMIN_ID,
    process.env.SEED_ADMIN_IDENTIFIER ?? 'admin@nomogreen.local',
    'ADMIN',
    'Quản trị NomoGreen',
    process.env.SEED_ADMIN_PASSWORD ?? SAMPLE_PASSWORD,
  );

  await seedMasterData(prisma, { approvedBy: admin.id });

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

  await prisma.knowledgeItem.upsert({
    where: { id: KNOWLEDGE_ANTHRACNOSE_ID },
    create: {
      id: KNOWLEDGE_ANTHRACNOSE_ID,
      kind: 'PEST_DISEASE',
      title: 'Phòng trừ bệnh thán thư trên cây trồng',
      summary:
        'Bệnh thán thư do nấm Colletotrichum gây vết bệnh nâu sẫm, thường có vân đồng tâm và viền vàng, nặng làm khô lá và thối quả. Tỉa bỏ bộ phận bệnh, giữ vườn thông thoáng, tránh tưới lên lá và tham khảo cán bộ kỹ thuật trước khi dùng thuốc.',
      content: [
        {
          type: 'paragraph',
          text: 'Vết bệnh thường bắt đầu là đốm nâu sẫm nhỏ, lan thành mảng lớn có vân đồng tâm và viền vàng, mô bệnh khô đi.',
        },
        {
          type: 'paragraph',
          text: 'Cắt bỏ lá, quả hoặc cành bị bệnh nặng mang ra khỏi khu trồng để giảm nguồn nấm lây lan.',
        },
        {
          type: 'paragraph',
          text: 'Tỉa cây để vườn thông thoáng, tưới gốc thay vì tưới lên mặt lá và theo dõi vết bệnh lan rộng để hỏi cán bộ kỹ thuật.',
        },
      ],
      scope: {
        speciesIds: [
          'CROP_CABBAGE_SWEET',
          'CROP_TOMATO',
          'CROP_CUCUMBER',
          'CROP_CHILI',
          'CROP_WATER_SPINACH',
        ],
      },
      sources: [
        {
          title: 'Hướng dẫn phòng trừ bệnh thán thư trên cây trồng',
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
    where: { id: KNOWLEDGE_LEAF_SPOT_ID },
    create: {
      id: KNOWLEDGE_LEAF_SPOT_ID,
      kind: 'PEST_DISEASE',
      title: 'Phòng trừ bệnh đốm lá trên rau',
      summary:
        'Bệnh đốm lá gây đốm tròn vàng nâu trên lá, làm giảm quang hợp. Tỉa bỏ lá bệnh, giữ ruộng thông thoáng và hạn chế tưới lên mặt lá.',
      content: [
        {
          type: 'paragraph',
          text: 'Ngắt bỏ lá bị đốm nặng mang ra khỏi khu trồng để giảm nguồn bệnh.',
        },
        {
          type: 'paragraph',
          text: 'Tỉa lá già, trồng đúng mật độ và tưới gốc để hạn chế ẩm trên mặt lá.',
        },
        {
          type: 'paragraph',
          text: 'Theo dõi diện tích đốm lan rộng và tham khảo cán bộ kỹ thuật trước khi dùng thuốc.',
        },
      ],
      scope: {
        speciesIds: [
          'CROP_CABBAGE_SWEET',
          'CROP_TOMATO',
          'CROP_CUCUMBER',
          'CROP_CHILI',
          'CROP_WATER_SPINACH',
        ],
      },
      sources: [
        {
          title: 'Hướng dẫn phòng trừ bệnh đốm lá rau',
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
    where: { id: PROFILE_NEWCASTLE_ID },
    create: {
      id: PROFILE_NEWCASTLE_ID,
      speciesIds: ['LIVESTOCK_CHICKEN', 'LIVESTOCK_DUCK'],
      domain: 'LIVESTOCK',
      commonName: 'Bệnh Newcastle',
      scientificName: 'Newcastle disease virus',
      symptomTags: ['khó thở', 'vẹo cổ', 'phân xanh trắng', 'bỏ ăn'],
      severity: 'HIGH',
      spreadRisk: 'HIGH',
      ipmSteps: [
        {
          order: 1,
          kind: 'BIOSECURITY',
          instruction: 'Cách ly đàn nghi bệnh và tiêu độc chuồng trại.',
        },
        {
          order: 2,
          kind: 'VACCINATION',
          instruction: 'Tham khảo cán bộ thú y về lịch tiêm phòng phù hợp.',
        },
      ],
      sources: [{ title: 'Hồ sơ Newcastle mẫu MVP' }],
      scope: { speciesIds: ['LIVESTOCK_CHICKEN', 'LIVESTOCK_DUCK'] },
      status: 'APPROVED',
      version: 1,
      authorId: editor.id,
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {},
  });

  await prisma.pestDiseaseProfile.upsert({
    where: { id: PROFILE_WHITE_SPOT_ID },
    create: {
      id: PROFILE_WHITE_SPOT_ID,
      speciesIds: ['AQUA_SHRIMP', 'AQUA_WHITELEG_SHRIMP'],
      domain: 'AQUA',
      commonName: 'Bệnh đốm trắng trên tôm',
      scientificName: 'White spot syndrome virus',
      symptomTags: ['đốm trắng', 'tôm bỏ ăn', 'chết nhanh'],
      severity: 'HIGH',
      spreadRisk: 'HIGH',
      ipmSteps: [
        {
          order: 1,
          kind: 'BIOSECURITY',
          instruction: 'Cách ly ao nghi bệnh và hạn chế di chuyển nước.',
        },
        {
          order: 2,
          kind: 'WATER_MANAGEMENT',
          instruction: 'Kiểm tra chất lượng nước và tham khảo cán bộ thủy sản.',
        },
      ],
      sources: [{ title: 'Hồ sơ bệnh đốm trắng mẫu MVP' }],
      scope: { speciesIds: ['AQUA_SHRIMP', 'AQUA_WHITELEG_SHRIMP'] },
      status: 'APPROVED',
      version: 1,
      authorId: editor.id,
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {
      speciesIds: ['AQUA_SHRIMP', 'AQUA_WHITELEG_SHRIMP'],
      scope: { speciesIds: ['AQUA_SHRIMP', 'AQUA_WHITELEG_SHRIMP'] },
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

  const leafSpotSpecies = [
    'CROP_CABBAGE_SWEET',
    'CROP_TOMATO',
    'CROP_CUCUMBER',
    'CROP_CHILI',
    'CROP_WATER_SPINACH',
  ];
  await prisma.pestDiseaseProfile.upsert({
    where: { id: PROFILE_LEAF_SPOT_ID },
    create: {
      id: PROFILE_LEAF_SPOT_ID,
      knowledgeItemId: KNOWLEDGE_LEAF_SPOT_ID,
      knowledgeVersion: 1,
      domain: 'CROP',
      speciesIds: leafSpotSpecies,
      commonName: 'Bệnh đốm lá',
      scientificName: 'Fungal leaf spot complex',
      symptomTags: [
        'đốm vàng',
        'đốm nâu',
        'đốm tròn',
        'viền vàng',
        'đốm trên lá',
      ],
      severity: 'MEDIUM',
      spreadRisk: 'MEDIUM',
      ipmSteps: [
        {
          order: 1,
          kind: 'CULTURAL',
          instruction: 'Tỉa lá bệnh, vệ sinh đồng ruộng để giảm nguồn bệnh.',
        },
        {
          order: 2,
          kind: 'MANUAL',
          instruction: 'Ngắt bỏ lá bị đốm nặng, hạn chế tưới lên mặt lá.',
        },
        {
          order: 3,
          kind: 'BIOLOGICAL',
          instruction:
            'Dùng biện pháp sinh học theo hướng dẫn và tham khảo cán bộ kỹ thuật.',
        },
      ],
      sources: [{ title: 'Hồ sơ bệnh đốm lá mẫu MVP' }],
      scope: { speciesIds: leafSpotSpecies },
      status: 'APPROVED',
      version: 1,
      authorId: editor.id,
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {
      knowledgeItemId: KNOWLEDGE_LEAF_SPOT_ID,
      knowledgeVersion: 1,
      domain: 'CROP',
    },
  });

  await prisma.pestDiseaseProfile.upsert({
    where: { id: PROFILE_ANTHRACNOSE_ID },
    create: {
      id: PROFILE_ANTHRACNOSE_ID,
      knowledgeItemId: KNOWLEDGE_ANTHRACNOSE_ID,
      knowledgeVersion: 1,
      domain: 'CROP',
      speciesIds: leafSpotSpecies,
      commonName: 'Bệnh thán thư',
      scientificName: 'Colletotrichum spp.',
      symptomTags: [
        'vết bệnh nâu sẫm',
        'vân đồng tâm',
        'viền vàng',
        'hoại tử khô',
        'đốm lớn lan rộng',
        'khô lá',
      ],
      severity: 'HIGH',
      spreadRisk: 'HIGH',
      ipmSteps: [
        {
          order: 1,
          kind: 'CULTURAL',
          instruction:
            'Tỉa bỏ bộ phận bệnh, vệ sinh đồng ruộng và tránh tưới lên mặt lá.',
        },
        {
          order: 2,
          kind: 'MANUAL',
          instruction:
            'Loại bỏ lá, quả bị bệnh nặng khỏi khu trồng để giảm nguồn nấm.',
        },
        {
          order: 3,
          kind: 'BIOLOGICAL',
          instruction:
            'Dùng biện pháp sinh học theo hướng dẫn và tham khảo cán bộ kỹ thuật trước khi dùng thuốc.',
        },
      ],
      sources: [{ title: 'Hồ sơ bệnh thán thư mẫu MVP' }],
      scope: { speciesIds: leafSpotSpecies },
      status: 'APPROVED',
      version: 1,
      authorId: editor.id,
      approvedBy: admin.id,
      approvedAt: new Date(),
    },
    update: {
      knowledgeItemId: KNOWLEDGE_ANTHRACNOSE_ID,
      knowledgeVersion: 1,
      domain: 'CROP',
      speciesIds: leafSpotSpecies,
      commonName: 'Bệnh thán thư',
      scientificName: 'Colletotrichum spp.',
      symptomTags: [
        'vết bệnh nâu sẫm',
        'vân đồng tâm',
        'viền vàng',
        'hoại tử khô',
        'đốm lớn lan rộng',
        'khô lá',
      ],
      severity: 'HIGH',
      spreadRisk: 'HIGH',
      ipmSteps: [
        {
          order: 1,
          kind: 'CULTURAL',
          instruction:
            'Tỉa bỏ bộ phận bệnh, vệ sinh đồng ruộng và tránh tưới lên mặt lá.',
        },
        {
          order: 2,
          kind: 'MANUAL',
          instruction:
            'Loại bỏ lá, quả bị bệnh nặng khỏi khu trồng để giảm nguồn nấm.',
        },
        {
          order: 3,
          kind: 'BIOLOGICAL',
          instruction:
            'Dùng biện pháp sinh học theo hướng dẫn và tham khảo cán bộ kỹ thuật trước khi dùng thuốc.',
        },
      ],
      sources: [{ title: 'Hồ sơ bệnh thán thư mẫu MVP' }],
      scope: { speciesIds: leafSpotSpecies },
      status: 'APPROVED',
    },
  });

  // Fake weather snapshots shadow real provider data for their whole TTL.
  await prisma.weatherSnapshot.deleteMany({ where: { source: 'seed-demo' } });
  await prisma.weatherAlert.deleteMany({ where: { source: 'seed-demo' } });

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
    {
      id: TARGET_USE_TOLTRAVET_AQUA_ID,
      productId: PRODUCT_TOLTRAVET_ID,
      speciesId: 'AQUA_TILAPIA',
      targetLabel: 'Cá rô phi',
      outputType: 'AQUA' as const,
      withholdDays: 21,
      contraindicated: false,
      note: 'Thời gian ngưng thuốc theo nhãn mẫu đã duyệt.',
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

  const domainStandards = [
    {
      id: STANDARDS_LIVESTOCK_ID,
      key: 'VIETGAP_LIVESTOCK_INTERNAL',
      title: 'Checklist chăn nuôi an toàn nội bộ (tham khảo)',
    },
    {
      id: STANDARDS_AQUA_ID,
      key: 'VIETGAP_AQUA_INTERNAL',
      title: 'Checklist thủy sản an toàn nội bộ (tham khảo)',
    },
  ] as const;
  for (const criteria of domainStandards) {
    await prisma.standardsCriteria.upsert({
      where: { id: criteria.id },
      create: {
        id: criteria.id,
        key: criteria.key,
        version: 1,
        title: criteria.title,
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
            title: 'Vật tư/vắc-xin có kiểm tra an toàn',
            description:
              'Mọi lần bón/phun/tiêm đã ghi đều có SafetyCheck tương ứng.',
            ruleType: 'INPUT_SAFETY',
          },
          {
            key: 'HARVEST_WITHHOLD',
            title: 'Không còn thời gian cách ly/ngưng thuốc hiệu lực',
            description:
              'Không có SafetyWindow đang còn hiệu lực tại thời điểm kiểm tra.',
            ruleType: 'NO_ACTIVE_WITHHOLD',
          },
        ],
        sources: [
          {
            title: 'Bộ tiêu chí nội bộ mẫu MVP',
            publisher: 'NomoGreen',
          },
        ],
        status: 'APPROVED',
        approvedBy: admin.id,
        approvedAt: new Date(),
      },
      update: {},
    });
  }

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

  const [approvedKnowledge, activeChunks] = await Promise.all([
    prisma.knowledgeItem.count({ where: { status: 'APPROVED' } }),
    prisma.knowledgeChunk.count({ where: { isActive: true } }),
  ]);
  console.log(
    `Seed MVP-1 hoàn tất. Knowledge APPROVED=${approvedKnowledge}, KnowledgeChunk active=${activeChunks}; seed không tự tạo vector — nếu chưa cấu hình embedding provider, RAG dùng lexical fallback (xem docs/runbook-rag.md).`,
  );
}

await main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
