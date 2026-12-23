import {
  book,
  FERTILIZE_NOTE,
  HARVEST_NOTE,
  PEST_NOTE,
  type SeedCareTemplate,
  TBKT_RAU,
  task,
  template,
  templateId,
  WATER_NOTE,
} from './template.js';

export const CROP_TEMPLATES: SeedCareTemplate[] = [
  template({
    id: templateId(501),
    code: 'care.rau-cai.v1',
    name: 'Rau cải',
    version: 3,
    domain: 'CROP',
    speciesIds: [
      'CROP_CABBAGE_SWEET',
      'CROP_MUSTARD_GREEN',
      'CROP_GENERIC_LEAFY',
      'CROP_BOK_CHOY',
    ],
    speciesLabels: ['cải ngọt', 'cải xanh', 'cải thìa', 'cải chíp', 'rau cải'],
    excludeLabels: ['bắp', 'thảo', 'củ'],
    basis: 'Lịch tính từ ngày gieo hạt thẳng, thu sau khoảng 30–35 ngày.',
    sources: [
      'Sở Nông nghiệp và Môi trường Hưng Yên: https://sonnmt.hungyen.gov.vn/ky-thuat-trong-rau-cai-ngot-nang-suat-cao-c223.html',
    ],
    stages: [
      {
        name: 'Gieo trồng',
        tasks: [
          task(
            'planting',
            0,
            'Gieo hạt / trồng cây con',
            'Đất nhỏ, ẩm; gieo đều rồi phủ trấu hoặc rơm mỏng.',
            '06:30',
          ),
          task('watering', [0, 1, 2], 'Tưới nước', WATER_NOTE),
        ],
      },
      {
        name: 'Nảy mầm',
        tasks: [
          task('watering', [3, 1, 9], 'Tưới nước', WATER_NOTE),
          task(
            'check',
            3,
            'Kiểm tra độ ẩm đất',
            'Bóp thử đất ở mặt luống: đất vừa ẩm, không khô nứt, không đọng nước.',
          ),
          task(
            'check',
            7,
            'Kiểm tra nảy mầm',
            'Xem hạt mọc đều chưa; chỗ mọc thưa thì gieo dặm.',
          ),
        ],
      },
      {
        name: 'Chăm sóc',
        tasks: [
          task('watering', [10, 2, 30], 'Tưới nước', WATER_NOTE),
          task('fertilize', 10, 'Bón thúc lần 1', FERTILIZE_NOTE, '06:30'),
          task(
            'weeding',
            12,
            'Tỉa cây, nhổ cỏ, xới đất',
            'Khi cây có 2–3 lá thật, tỉa còn khoảng 15–20 cm một cây rồi vun gốc.',
          ),
          task('check', [14, 5, 24], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task('fertilize', 18, 'Bón thúc lần 2', FERTILIZE_NOTE, '06:30'),
          task(
            'check',
            28,
            'Kiểm tra trước thu hoạch',
            'Xem lá, sâu bệnh và thời gian cách ly nếu đã bón hoặc phun.',
          ),
          task('harvest', 32, 'Thu hoạch rau cải', HARVEST_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(502),
    code: 'care.rau-muong.v1',
    name: 'Rau muống',
    version: 3,
    domain: 'CROP',
    speciesIds: ['CROP_WATER_SPINACH'],
    speciesLabels: ['rau muống', 'rau muống nước'],
    basis:
      'Lịch tính từ ngày gieo hoặc trồng hom, cắt lứa đầu sau khoảng 22–30 ngày rồi cắt thêm 2 lứa.',
    sources: [
      'Giống cây trồng Phú Nông, quy trình rau muống PN 018: https://phunongseeds.com/wp-content/uploads/2026/06/3.RAU-MUONG-PN-018-Quy-trinh-ky-thuat.pdf',
      TBKT_RAU,
    ],
    stages: [
      {
        name: 'Gieo trồng',
        tasks: [
          task(
            'planting',
            0,
            'Gieo hạt / trồng hom rau muống',
            'Giữ mặt luống ẩm, gieo hoặc trồng hom cách đều.',
            '06:30',
          ),
          task('watering', [0, 1, 2], 'Tưới nước', WATER_NOTE),
        ],
      },
      {
        name: 'Nảy mầm',
        tasks: [
          task('watering', [3, 1, 9], 'Tưới nước', WATER_NOTE),
          task(
            'check',
            3,
            'Kiểm tra độ ẩm đất',
            'Bóp thử đất ở mặt luống: đất vừa ẩm, không khô nứt, không đọng nước.',
          ),
          task(
            'check',
            7,
            'Kiểm tra nảy mầm / bén rễ',
            'Xem hạt nảy mầm hoặc hom bén rễ chưa; chỗ thưa thì dặm lại.',
          ),
          task('fertilize', 9, 'Bón thúc cây con', FERTILIZE_NOTE, '06:30'),
        ],
      },
      {
        name: 'Chăm sóc',
        tasks: [
          task('watering', [10, 1, 26], 'Tưới nước', WATER_NOTE),
          task('check', [14, 5, 24], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task('harvest', 27, 'Cắt rau muống lứa đầu', HARVEST_NOTE, '06:30'),
        ],
      },
      {
        name: 'Cắt các lứa sau',
        tasks: [
          task('watering', [28, 1, 62], 'Tưới nước', WATER_NOTE),
          task(
            'fertilize',
            [29, 18, 47],
            'Bón thúc sau khi cắt',
            FERTILIZE_NOTE,
            '06:30',
          ),
          task('check', [34, 7, 55], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task(
            'harvest',
            [45, 18, 63],
            'Cắt rau muống lứa tiếp',
            HARVEST_NOTE,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(505),
    code: 'care.ca-chua.v1',
    name: 'Cà chua',
    domain: 'CROP',
    speciesIds: ['CROP_TOMATO'],
    speciesLabels: ['cà chua'],
    basis:
      'Lịch tính từ ngày trồng cây con ra luống, thu quả đầu sau khoảng 70–75 ngày. Nếu bắt đầu từ gieo hạt thì cộng thêm thời gian vườn ươm.',
    sources: [
      'Viện Khoa học Nông nghiệp Việt Nam, giống C155: https://vaas.vn/vi/giong/giong-ca-chua-c155',
      'Giống cây trồng Phú Nông, cà chua bi PN 99: https://phunongseeds.com/wp-content/uploads/2026/06/3.CA-CHUA-BI-PN-99_ky-thuat-trong.pdf',
      TBKT_RAU,
    ],
    stages: [
      {
        name: 'Hồi xanh',
        tasks: [
          task(
            'planting',
            0,
            'Trồng cây con cà chua',
            'Trồng lúc chiều mát, tưới ngay sau khi trồng.',
            '16:30',
          ),
          task('watering', [0, 1, 9], 'Tưới nước', WATER_NOTE, '17:00'),
          task(
            'check',
            4,
            'Kiểm tra cây sau trồng',
            'Xem cây đứng ngọn chưa; cây chết thì trồng dặm.',
          ),
          task(
            'weeding',
            8,
            'Xới phá váng, vun gốc',
            'Xới nhẹ quanh gốc, vun đất và nhổ cỏ.',
          ),
        ],
      },
      {
        name: 'Phát triển thân lá',
        tasks: [
          task('watering', [10, 2, 30], 'Tưới nước', WATER_NOTE),
          task('fertilize', 12, 'Bón thúc lần 1', FERTILIZE_NOTE, '06:30'),
          task('check', [15, 7, 29], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task(
            'pruning',
            [21, 5, 31],
            'Tỉa nhánh nách',
            'Vặt mầm nách khi còn nhỏ, giữ 1–2 thân chính.',
          ),
          task(
            'pruning',
            27,
            'Cắm giàn, buộc cây',
            'Cắm giàn chữ A và buộc thân để quả không chạm đất.',
          ),
        ],
      },
      {
        name: 'Ra hoa, đậu quả',
        tasks: [
          task('watering', [32, 2, 70], 'Tưới nước', WATER_NOTE),
          task(
            'fertilize',
            33,
            'Bón thúc lần 2 khi ra hoa',
            FERTILIZE_NOTE,
            '06:30',
          ),
          task(
            'pruning',
            [36, 5, 61],
            'Tỉa nhánh, buộc cây',
            'Vặt mầm nách, bỏ lá già sát gốc và buộc thêm thân.',
          ),
          task('check', [38, 7, 66], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task(
            'fertilize',
            50,
            'Bón thúc lần 3 khi quả đậu rộ',
            FERTILIZE_NOTE,
            '06:30',
          ),
        ],
      },
      {
        name: 'Thu quả',
        tasks: [
          task('harvest', 72, 'Thu cà chua đợt đầu', HARVEST_NOTE, '06:30'),
          task('watering', [73, 2, 97], 'Tưới nước', WATER_NOTE),
          task(
            'fertilize',
            74,
            'Bón thúc sau đợt quả đầu',
            FERTILIZE_NOTE,
            '06:30',
          ),
          task('harvest', [78, 4, 98], 'Thu cà chua', HARVEST_NOTE, '06:30'),
          task('check', [80, 7, 94], 'Kiểm tra sâu bệnh', PEST_NOTE),
        ],
      },
    ],
  }),
  template({
    id: templateId(506),
    code: 'care.dua-leo.v1',
    name: 'Dưa leo',
    domain: 'CROP',
    speciesIds: ['CROP_CUCUMBER'],
    speciesLabels: ['dưa leo', 'dưa chuột'],
    basis:
      'Lịch tính từ ngày gieo hạt, thu quả đầu sau khoảng 30–40 ngày và thu tiếp khoảng một tháng.',
    sources: [
      'Giống cây trồng Phú Nông, dưa leo PN 668: https://phunongseeds.com/wp-content/uploads/2026/06/3.-DUA-LEO-PN-668-Quy-trinh-canh-tac.pdf',
      'Nông nghiệp và Môi trường: https://nongnghiepmoitruong.vn/quy-trinh-trong-dua-leo-d59416.html',
      TBKT_RAU,
    ],
    stages: [
      {
        name: 'Gieo và cây con',
        tasks: [
          task(
            'planting',
            0,
            'Gieo hạt dưa leo',
            'Gieo hạt vào lỗ đã trộn phân chuồng hoai; gieo thêm ít bầu để dặm.',
            '06:30',
          ),
          task('watering', [0, 1, 14], 'Tưới nước', WATER_NOTE),
          task(
            'check',
            6,
            'Kiểm tra cây mọc, trồng dặm',
            'Chỗ hạt không mọc thì trồng dặm bằng cây bầu.',
          ),
          task('fertilize', 8, 'Tưới phân loãng lần đầu', FERTILIZE_NOTE),
        ],
      },
      {
        name: 'Leo giàn',
        tasks: [
          task('watering', [15, 1, 36], 'Tưới nước', WATER_NOTE),
          task('check', [16, 5, 31], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task(
            'fertilize',
            18,
            'Bón thúc lần 1, xới vun gốc',
            FERTILIZE_NOTE,
            '06:30',
          ),
          task(
            'pruning',
            20,
            'Cắm giàn cho dưa leo',
            'Khi cây ra tua cuốn, cắm giàn chữ A cao 2,5–3 m và buộc ngọn.',
          ),
          task(
            'fertilize',
            32,
            'Bón thúc lần 2 khi ra hoa',
            FERTILIZE_NOTE,
            '06:30',
          ),
        ],
      },
      {
        name: 'Thu quả',
        tasks: [
          task('harvest', 37, 'Thu dưa leo đợt đầu', HARVEST_NOTE, '06:30'),
          task('watering', [37, 1, 66], 'Tưới nước', WATER_NOTE),
          task('harvest', [39, 2, 67], 'Thu dưa leo', HARVEST_NOTE, '06:30'),
          task('check', [40, 6, 64], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task(
            'fertilize',
            48,
            'Bón thúc sau đợt quả đầu',
            FERTILIZE_NOTE,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(507),
    code: 'care.ot.v1',
    name: 'Ớt',
    domain: 'CROP',
    speciesIds: ['CROP_CHILI'],
    speciesLabels: ['ớt', 'ớt cay'],
    basis:
      'Lịch tính từ ngày trồng cây con ra luống, cả vụ khoảng 135–165 ngày. Ngày bón khi ra hoa, quả rộ và ngày thu đầu là ước tính, bạn xem cây để làm sớm hoặc muộn hơn.',
    sources: [
      'Sở Nông nghiệp Lạng Sơn, Quyết định 94/QĐ-SNN ngày 13/4/2022: https://sonnmt.langson.gov.vn/upload/105376/fck/stnmtls/C%C3%A2y%20%E1%BB%9At.docx',
      'Thời báo Kinh tế Sài Gòn (thu đầu 80–85 ngày): https://thesaigontimes.vn/canh-tac-ot-trong-nha-luoi-de-xuat-khau-di-eu/',
    ],
    stages: [
      {
        name: 'Hồi xanh',
        tasks: [
          task(
            'planting',
            0,
            'Trồng cây con ớt',
            'Trồng lúc chiều mát, tưới đủ ẩm sau trồng.',
            '16:30',
          ),
          task('watering', [0, 1, 13], 'Tưới nước', WATER_NOTE, '17:00'),
          task(
            'check',
            4,
            'Kiểm tra cây sau trồng',
            'Xem cây hồi xanh chưa; cây chết thì trồng dặm.',
          ),
          task(
            'weeding',
            8,
            'Xới phá váng, vun gốc',
            'Không dùng màng phủ thì xới nhẹ quanh gốc và nhổ cỏ.',
          ),
          task('fertilize', 12, 'Bón thúc lần 1', FERTILIZE_NOTE, '06:30'),
        ],
      },
      {
        name: 'Phát triển, ra hoa',
        tasks: [
          task('watering', [14, 2, 58], 'Tưới nước', WATER_NOTE),
          task('check', [17, 7, 59], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task(
            'pruning',
            37,
            'Làm giàn, buộc cây',
            'Làm giàn chữ A hoặc hàng rào, buộc cây bằng dây mềm.',
          ),
          task(
            'fertilize',
            42,
            'Bón thúc lần 2 khi ra hoa',
            FERTILIZE_NOTE,
            '06:30',
          ),
        ],
      },
      {
        name: 'Nuôi quả',
        tasks: [
          task('watering', [60, 2, 80], 'Tưới nước', WATER_NOTE),
          task('check', [66, 7, 80], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task(
            'fertilize',
            69,
            'Bón thúc lần 3 khi quả rộ',
            FERTILIZE_NOTE,
            '06:30',
          ),
        ],
      },
      {
        name: 'Thu quả',
        tasks: [
          task('harvest', 82, 'Thu ớt đợt đầu', HARVEST_NOTE, '06:30'),
          task('watering', [83, 2, 143], 'Tưới nước', WATER_NOTE),
          task(
            'fertilize',
            86,
            'Bón thúc sau đợt quả đầu',
            FERTILIZE_NOTE,
            '06:30',
          ),
          task('check', [88, 7, 137], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task('harvest', [90, 7, 146], 'Thu ớt', HARVEST_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(514),
    code: 'care.cai-bap.v1',
    name: 'Cải bắp',
    domain: 'CROP',
    speciesIds: ['CROP_CABBAGE'],
    speciesLabels: ['cải bắp', 'bắp cải'],
    basis:
      'Lịch tính từ ngày trồng cây con ra luống, thu khi bắp cuộn chặt, khoảng 80–90 ngày tùy giống. Nếu bắt đầu từ gieo hạt thì cộng thêm khoảng 20–25 ngày vườn ươm.',
    sources: [
      book('Quản lý sản xuất rau an toàn trái vụ', 298),
      'Đại Đoàn Kết, trồng bắp cải (ngày bón thúc, trải lá bàng): https://daidoanket.vn/trong-bap-cai-10088799.html',
      'National Horticulture Board, cải bắp (ngày thu sau trồng): https://www.nhb.gov.in/pdf/vegetable/cabbage/cab012.pdf',
    ],
    stages: [
      {
        name: 'Hồi xanh',
        tasks: [
          task(
            'planting',
            0,
            'Trồng cây con cải bắp',
            'Trồng lúc chiều mát, tưới ngay sau khi trồng.',
            '16:30',
          ),
          task(
            'watering',
            [1, 1, 8],
            'Tưới nước',
            'Tưới sáng sớm và chiều mát cho đến khi cây hồi xanh.',
          ),
          task('check', 5, 'Kiểm tra cây sau trồng', 'Cây chết thì trồng dặm.'),
        ],
      },
      {
        name: 'Phát triển lá',
        tasks: [
          task('watering', [11, 3, 47], 'Tưới nước', WATER_NOTE),
          task('check', [12, 5, 47], 'Kiểm tra sâu tơ, sâu bệnh', PEST_NOTE),
          task(
            'fertilize',
            15,
            'Bón thúc lần 1, làm cỏ, vun gốc',
            FERTILIZE_NOTE,
            '06:30',
          ),
          task(
            'fertilize',
            34,
            'Bón thúc lần 2 khi cây trải lá bàng',
            `Làm cỏ, xới và vun gốc cùng lúc. ${FERTILIZE_NOTE}`,
            '06:30',
          ),
        ],
      },
      {
        name: 'Cuộn bắp',
        tasks: [
          task(
            'fertilize',
            49,
            'Bón thúc lần 3 khi bắt đầu cuộn bắp',
            FERTILIZE_NOTE,
            '06:30',
          ),
          task('watering', [50, 3, 80], 'Tưới nước', WATER_NOTE),
          task('check', [52, 5, 82], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task(
            'harvest',
            84,
            'Thu hoạch cải bắp',
            `Thu khi bắp cuộn chặt, mặt bắp mịn, lá xếp căng; giống sớm có thể thu trước. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(515),
    code: 'care.xa-lach.v1',
    name: 'Xà lách',
    domain: 'CROP',
    speciesIds: ['CROP_LETTUCE'],
    speciesLabels: ['xà lách', 'rau diếp'],
    excludeLabels: ['xoong'],
    basis:
      'Lịch cho xà lách cuộn bắp, tính từ ngày trồng cây con ra luống, thu sau khoảng 50–90 ngày. Loại không cuộn hoặc để nhà ăn thì thu sớm hơn.',
    sources: [book('Quản lý sản xuất rau an toàn trái vụ', 298)],
    stages: [
      {
        name: 'Hồi xanh',
        tasks: [
          task(
            'planting',
            0,
            'Trồng cây con xà lách',
            'Trồng lúc chiều mát, tưới đủ ẩm sau trồng.',
            '16:30',
          ),
          task('watering', [1, 1, 9], 'Tưới nước', WATER_NOTE),
          task('check', 4, 'Kiểm tra cây sau trồng', 'Cây chết thì trồng dặm.'),
          task(
            'fertilize',
            8,
            'Bón thúc lần 1, xới đất, làm cỏ',
            FERTILIZE_NOTE,
            '06:30',
          ),
        ],
      },
      {
        name: 'Trải lá, cuộn bắp',
        tasks: [
          task(
            'watering',
            [11, 2, 53],
            'Tưới nước',
            'Tưới phun nhẹ bằng nước sạch; đất còn ẩm hoặc vừa mưa thì bỏ qua, không để đọng nước ở rãnh.',
          ),
          task('check', [14, 5, 49], 'Kiểm tra sâu bệnh', PEST_NOTE),
          task(
            'fertilize',
            22,
            'Bón thúc lần 2, xới đất, làm cỏ',
            FERTILIZE_NOTE,
            '06:30',
          ),
          task(
            'harvest',
            55,
            'Thu hoạch xà lách',
            `Thu khi bắp cuộn chắc, tránh ngày mưa. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(516),
    code: 'care.dua-hau.v1',
    name: 'Dưa hấu',
    domain: 'CROP',
    speciesIds: ['CROP_WATERMELON'],
    speciesLabels: ['dưa hấu'],
    basis:
      'Lịch tính từ ngày trồng cây bầu ra luống, thu khoảng 60 ngày, tức 30–35 ngày sau thụ phấn.',
    sources: [book('Quản lý sản xuất rau an toàn trái vụ', 298)],
    stages: [
      {
        name: 'Bén rễ',
        tasks: [
          task(
            'planting',
            0,
            'Trồng cây dưa hấu',
            'Rạch bầu, đặt cây vào lỗ, lấp đất kín nhưng không trồng quá sâu.',
            '16:30',
          ),
          task('watering', [0, 1, 3], 'Tưới nước', WATER_NOTE, '17:00'),
          task(
            'check',
            [5, 5, 15],
            'Kiểm tra cây con, sâu bệnh',
            `Cây chết thì trồng dặm. ${PEST_NOTE}`,
          ),
          task('watering', [6, 3, 18], 'Xem độ ẩm, tưới nước', WATER_NOTE),
          task(
            'fertilize',
            8,
            'Tưới phân loãng lần 1',
            FERTILIZE_NOTE,
            '06:30',
          ),
          task('fertilize', 16, 'Tưới phân loãng lần 2', FERTILIZE_NOTE),
        ],
      },
      {
        name: 'Bò dây, thụ phấn',
        tasks: [
          task(
            'pruning',
            19,
            'Trải rơm, sửa dây dưa',
            'Khi dây ngả ngọn, trải rơm rạ cho tua bám để gió không lật dây; nhổ cỏ ở rãnh.',
          ),
          task('watering', [21, 3, 36], 'Xem độ ẩm, tưới nước', WATER_NOTE),
          task(
            'fertilize',
            23,
            'Bón thúc lần 3 khi ra hoa',
            FERTILIZE_NOTE,
            '06:30',
          ),
          task(
            'check',
            [26, 1, 31],
            'Thụ phấn cho dưa',
            'Làm buổi sáng 6–9 giờ khi hoa nở; ghi ngày để tính ngày thu.',
            '06:30',
          ),
          task('check', [34, 5, 39], 'Kiểm tra sâu bệnh', PEST_NOTE),
        ],
      },
      {
        name: 'Nuôi quả',
        tasks: [
          task(
            'watering',
            [39, 3, 54],
            'Xem độ ẩm, tưới nước',
            `Tưới rãnh đủ ngấm rồi tháo nước ngay. ${WATER_NOTE}`,
          ),
          task('fertilize', [40, 7, 47], 'Bón thúc nuôi quả', FERTILIZE_NOTE),
          task('check', [44, 5, 54], 'Kiểm tra quả và sâu bệnh', PEST_NOTE),
          task(
            'fertilize',
            52,
            'Bón kali lần cuối',
            `Bón khoảng 10 ngày trước khi thu. ${FERTILIZE_NOTE}`,
          ),
          task(
            'check',
            [57, 2, 61],
            'Ngừng tưới, xem quả chín',
            'Ngừng tưới 5–7 ngày trước khi thu. Quả chín thì tua ở đốt quả vàng, chỗ chạm đất vàng, gõ nghe trầm.',
          ),
          task('harvest', 62, 'Thu hoạch dưa hấu', HARVEST_NOTE, '06:30'),
        ],
      },
    ],
  }),
];
