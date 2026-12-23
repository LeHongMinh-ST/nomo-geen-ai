import {
  book,
  HARVEST_NOTE,
  type SeedCareTemplate,
  task,
  template,
  templateId,
} from './template.js';

const POND_NOTE =
  'Xem màu nước, mùi và độ trong; đo pH và oxy nếu có dụng cụ. Cá, tôm nổi đầu lúc sáng sớm thì thêm nước mới ngay.';
const LIME_NOTE =
  'Lượng vôi theo diện tích và độ pH của ao; hòa nước rồi rải đều, tránh lúc nắng gắt.';
const SAMPLE_NOTE =
  'Cân một số con để chỉnh lượng thức ăn; xem con nào có vết loét, bỏ ăn.';
const WATER_CHANGE_NOTE =
  'Thay từ từ, nước lấy vào phải sạch và qua lưới lọc; nước bẩn nhanh thì thay sớm hơn.';
const FEED_TRAY_NOTE =
  'Rửa sàn ăn trước khi cho ăn. Hôm trước ăn hết thì tăng một ít, còn thừa thì giảm. Xem cá có bơi, ăn bình thường không.';
const SHRIMP_WATER_NOTE =
  'Đo oxy, pH, độ mặn và nhiệt độ; lệch nhiều thì chạy quạt nước và báo kỹ thuật viên.';
const CLAM_WATER_NOTE =
  'Đo nhiệt độ, pH, độ mặn; mưa lũ hoặc nắng gắt thì đo hằng ngày. Bất thường thì hỏi kỹ thuật viên để kịp san hoặc thu ngao.';
const CLAM_NET_NOTE =
  'Cọ lưới cho nước thông; chỗ ngao dồn dày thì cào ra rải đều lại. Mùa thu đông thì hạn chế cào.';
const CATFISH_FEED_NOTE =
  'Khoảng 10–15% trọng lượng đàn mỗi ngày, bớt khi còn thừa. Xem bờ ao và lưới cống vì cá trê hay chui lỗ.';
const SNAKEHEAD_FEED_NOTE =
  'Cho ăn 5–6 giờ sáng và 16–17 giờ chiều. Xem hôm trước còn thừa không rồi mới cho ăn; thức ăn phải tươi.';
const SNAKEHEAD_WATER_NOTE =
  'Mỗi tháng thay 2–3 lần; cho nước vào nhẹ, đầu vòi xa bờ để cá không nhảy ra.';
const FROG_WATER_NOTE =
  'Thay nước hằng ngày nếu được, không thì vớt sạch phân và thức ăn thừa; nước bẩn làm ếch dễ bệnh.';
const TURTLE_FEED_NOTE =
  'Cá, ốc, tôm tươi cắt vừa miệng, khoảng 3–6% trọng lượng đàn, buổi tối nhiều hơn buổi sáng. Xem bờ rào, cống để ba ba không trốn.';
const GRASS_CARP_FEED_NOTE =
  'Cỏ tươi khoảng 30–40% trọng lượng cá, thêm ít cám; vớt cọng cỏ thừa. Sáng sớm cá nổi đầu lâu thì ngừng cho ăn và thêm nước.';
const RED_TILAPIA_FEED_NOTE =
  'Thức ăn viên nổi, theo sức ăn của cá; xem cá nổi đầu, lưới cống hoặc lưới lồng.';

export const AQUA_TEMPLATES: SeedCareTemplate[] = [
  template({
    id: templateId(511),
    code: 'care.ca-ro-phi.v1',
    name: 'Cá rô phi',
    domain: 'AQUA',
    speciesIds: ['AQUA_TILAPIA'],
    speciesLabels: ['cá rô phi', 'rô phi'],
    excludeLabels: ['giống', 'đỏ'],
    basis: 'Lịch tính từ ngày thả cá giống vào ao, thu sau khoảng 5–6 tháng.',
    sources: [
      'VOV, kỹ thuật nuôi cá rô phi đơn tính: https://vov.vn/kinh-te/ky-thuat-nuoi-ca-ro-phi-don-tinh-389869.vov',
      'Nông nghiệp và Môi trường, nuôi cá rô phi VietGAP: https://nongnghiepmoitruong.vn/hieu-qua-nuoi-ca-ro-phi-vietgap-d234556.html',
    ],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 29],
            'Cho cá ăn 2 lần, xem ao',
            'Tháng đầu khoảng 3–5% trọng lượng đàn mỗi ngày, bớt khi cá ăn thừa. Xem bờ ao, lưới cống và cá nổi đầu.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [3, 7, 24],
            'Kiểm tra nước ao',
            'Xem màu nước, độ trong, đo pH và oxy nếu có dụng cụ.',
          ),
          task(
            'weighing',
            14,
            'Chài cá, cân mẫu',
            'Cân một số con để chỉnh lượng thức ăn.',
          ),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [30, 1, 59],
            'Cho cá ăn 2 lần, xem ao',
            'Tháng thứ hai khoảng 2–3% trọng lượng đàn mỗi ngày. Xem bờ ao, lưới cống và cá nổi đầu.',
            '06:30',
          ),
          task(
            'weighing',
            [28, 14, 56],
            'Chài cá, cân mẫu',
            'Cân một số con để chỉnh lượng thức ăn.',
          ),
          task(
            'water_quality_check',
            [31, 7, 59],
            'Kiểm tra nước ao',
            'Xem màu nước, độ trong, đo pH và oxy nếu có dụng cụ.',
          ),
          task(
            'water_quality_check',
            33,
            'Rải vôi khử trùng ao',
            'Mỗi tháng một lần, lượng vôi theo diện tích và độ pH của ao.',
          ),
        ],
      },
      {
        name: 'Nuôi thương phẩm',
        tasks: [
          task(
            'feeding',
            [60, 1, 163],
            'Cho cá ăn 2 lần, xem ao',
            'Từ tháng thứ ba khoảng 0,5–1% trọng lượng đàn mỗi ngày, kết hợp thức ăn tự nhiên. Xem cá nổi đầu lúc sáng sớm.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [63, 30, 153],
            'Rải vôi khử trùng ao',
            'Mỗi tháng một lần, lượng vôi theo diện tích và độ pH của ao.',
          ),
          task(
            'water_quality_check',
            [66, 7, 157],
            'Kiểm tra nước ao',
            'Xem màu nước, độ trong, đo pH và oxy nếu có dụng cụ.',
          ),
          task(
            'weighing',
            [70, 14, 154],
            'Chài cá, cân mẫu',
            'Cân một số con để chỉnh lượng thức ăn và tính ngày bán.',
          ),
          task(
            'harvest',
            165,
            'Thu hoạch cá rô phi',
            `Ngừng cho ăn trước 1 ngày. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(512),
    code: 'care.ca-chep.v1',
    name: 'Cá chép',
    domain: 'AQUA',
    speciesIds: ['AQUA_CARP'],
    speciesLabels: ['cá chép'],
    excludeLabels: ['giống', 'cảnh', 'koi'],
    basis: 'Lịch tính từ ngày thả cá giống vào ao, thu sau khoảng 8–10 tháng.',
    sources: [
      'Trung tâm Giống nông nghiệp Lào Cai, nuôi cá chép lai: http://trungtamgiongnnlaocai.com.vn/ky-thuat-nuoi-ca-chep-lai.html',
      'Trung tâm Khuyến nông Ninh Bình: https://gntt.ninhbinh.gov.vn/khuyen-nong/ky-thuat-nuoi-ca-chep-thuong-pham-mau-lon-thu-loi-nhuan-khung-141.html',
    ],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 59],
            'Cho cá ăn sáng và chiều, xem ao',
            'Cho ăn đúng giờ, đúng chỗ trên sàn ăn. Sáng sớm xem cá nổi đầu, màu nước, bờ ao và cống.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [15, 15, 45],
            'Rải vôi khử trùng ao',
            'Định kỳ 15 ngày, lượng vôi theo diện tích ao.',
          ),
          task(
            'weighing',
            [31, 30, 59],
            'Kéo lưới, cân mẫu cá',
            'Xem cá lớn đều không, có bệnh không để chỉnh thức ăn.',
          ),
        ],
      },
      {
        name: 'Nuôi thương phẩm',
        tasks: [
          task(
            'feeding',
            [60, 1, 267],
            'Cho cá ăn sáng và chiều, xem ao',
            'Cho ăn đúng giờ, đúng chỗ trên sàn ăn. Sáng sớm xem cá nổi đầu, màu nước, bờ ao và cống.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [60, 15, 255],
            'Rải vôi khử trùng ao',
            'Định kỳ 15 ngày, lượng vôi theo diện tích ao.',
          ),
          task(
            'weighing',
            [61, 30, 241],
            'Kéo lưới, cân mẫu cá',
            'Xem cá lớn đều không, có bệnh không để chỉnh thức ăn.',
          ),
          task(
            'water_quality_check',
            [68, 30, 248],
            'Thay nước ao',
            'Từ tháng thứ ba, mỗi lần thay khoảng 30% nước; nước bẩn nhanh thì thay thêm.',
          ),
          task(
            'harvest',
            270,
            'Thu hoạch cá chép',
            `Ngừng cho ăn trước 1–2 ngày. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(513),
    code: 'care.tom-su.v1',
    name: 'Tôm sú',
    domain: 'AQUA',
    speciesIds: ['AQUA_SHRIMP'],
    speciesLabels: ['tôm sú'],
    excludeLabels: ['thẻ', 'càng', 'giống'],
    basis:
      'Lịch cho tôm sú, tính từ ngày thả tôm giống PL15, thu sau khoảng 3–4 tháng. Lịch này không dùng cho tôm thẻ.',
    sources: [
      'Tiêu chuẩn ngành 28TCN 171:2001 nuôi thâm canh tôm sú: https://thuysanvietnam.com.vn/tieu-chuan-nganh-ve-quy-trinh-cong-nghe-nuoi-tham-canh-tom-su/',
      'Thủy sản Việt Nam, nuôi tôm thâm canh và bán thâm canh: https://thuysanvietnam.com.vn/quy-trinh-nuoi-tom-tham-canh-ban-tham-canh/',
    ],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 19],
            'Cho tôm ăn 3 lần',
            'Lượng ăn theo bao bì. Mưa, nắng gắt hoặc tôm lột vỏ thì giảm còn khoảng 70–80%.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [0, 1, 19],
            'Đo nước ao tôm',
            'Đo oxy, pH, độ trong và nhiệt độ; lệch nhiều thì chạy quạt nước và báo kỹ thuật viên.',
            '06:00',
          ),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [20, 1, 119],
            'Cho tôm ăn 3 lần, xem sàng ăn',
            'Xem thức ăn thừa trên sàng để tăng giảm cữ sau. Mưa, nắng gắt hoặc tôm lột vỏ thì giảm còn khoảng 70–80%.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [20, 1, 119],
            'Đo nước ao tôm',
            'Đo oxy, pH, độ trong và nhiệt độ; lệch nhiều thì chạy quạt nước và báo kỹ thuật viên.',
            '06:00',
          ),
          task(
            'weighing',
            [30, 10, 110],
            'Chài tôm, cân mẫu',
            'Lấy khoảng 30 con để xem tốc độ lớn, vỏ, gan và ruột tôm.',
          ),
          task(
            'harvest',
            120,
            'Thu hoạch tôm sú',
            `Mốc ước tính, xem cỡ tôm thực tế. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(522),
    code: 'care.tom-the.v1',
    name: 'Tôm thẻ chân trắng',
    domain: 'AQUA',
    speciesIds: ['AQUA_WHITELEG_SHRIMP', 'AQUA_SHRIMP'],
    speciesLabels: ['tôm thẻ', 'thẻ chân trắng'],
    excludeLabels: ['sú', 'càng', 'giống'],
    basis:
      'Lịch tính từ ngày thả tôm giống, thu sau khoảng 2,5–3 tháng. Lịch này không dùng cho tôm sú.',
    sources: [book('Hướng dẫn kỹ thuật nuôi trồng thuỷ sản, tập 1', 505)],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 29],
            'Cho tôm ăn 4 lần',
            'Lượng ăn theo bao bì, tăng dần mỗi ngày; cho ăn nhiều vào sáng và tối, ban ngày ít hơn.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [0, 1, 29],
            'Đo nước ao tôm',
            SHRIMP_WATER_NOTE,
          ),
          task(
            'check',
            [14, 5, 29],
            'Đặt vó, xem tôm',
            'Xem tôm khỏe không, ruột có thức ăn không và thức ăn thừa trên vó.',
          ),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [30, 1, 88],
            'Cho tôm ăn 3–4 lần, xem vó',
            'Xem thức ăn thừa trên vó để tăng giảm cữ sau. Tôm chưa lột vỏ thì cứ 10–15 ngày ngừng ăn 1 ngày cho sạch đáy ao.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [30, 1, 89],
            'Đo nước ao tôm',
            SHRIMP_WATER_NOTE,
          ),
          task(
            'weighing',
            [32, 10, 82],
            'Chài mẫu, cân thử',
            'Xem cỡ tôm, vỏ, gan và ruột để chỉnh thức ăn.',
          ),
          task(
            'water_quality_check',
            [38, 15, 83],
            'Rải vôi cải tạo đáy ao',
            LIME_NOTE,
          ),
          task(
            'harvest',
            90,
            'Thu hoạch tôm thẻ',
            `Mốc ước tính, xem cỡ tôm thực tế. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(523),
    code: 'care.tom-cang-xanh.v1',
    name: 'Tôm càng xanh',
    domain: 'AQUA',
    speciesIds: ['AQUA_GIANT_PRAWN'],
    speciesLabels: ['tôm càng xanh', 'tôm càng'],
    excludeLabels: ['giống'],
    basis: 'Lịch tính từ ngày thả tôm giống vào ao, thu sau khoảng 5–7 tháng.',
    sources: [book('Hướng dẫn kỹ thuật nuôi trồng thuỷ sản, tập 1', 505)],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 29],
            'Cho tôm ăn 4 lần',
            'Tháng đầu rải thức ăn đều khắp ao vì tôm nhỏ chưa tìm mồi giỏi; xem sàng ăn để tăng giảm.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [3, 7, 24],
            'Kiểm tra nước ao',
            POND_NOTE,
          ),
          task('water_quality_check', 14, 'Rải vôi ổn định nước ao', LIME_NOTE),
          task('weighing', 15, 'Chài mẫu, cân thử', SAMPLE_NOTE),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [30, 1, 178],
            'Cho tôm ăn 4 lần, xem sàng ăn',
            'Còn thức ăn thừa thì giảm, hết sạch thì thêm. Tôm lột vỏ nhiều thì giảm thức ăn.',
            '06:30',
          ),
          task('weighing', [30, 15, 165], 'Chài mẫu, cân thử', SAMPLE_NOTE),
          task(
            'water_quality_check',
            [28, 14, 168],
            'Rải vôi ổn định nước ao',
            `Rải thêm sau mưa lớn. ${LIME_NOTE}`,
          ),
          task(
            'water_quality_check',
            [37, 14, 177],
            'Thay nước ao',
            'Từ tháng thứ hai thay nước ít nhất 2 tuần một lần, nước xấu thì thay sớm hơn.',
          ),
          task(
            'harvest',
            180,
            'Thu hoạch tôm càng xanh',
            `Thu tôm đạt cỡ trước. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(524),
    code: 'care.ngao.v1',
    name: 'Ngao',
    domain: 'AQUA',
    speciesIds: ['AQUA_CLAM'],
    speciesLabels: ['ngao', 'nghêu'],
    excludeLabels: ['giống'],
    basis:
      'Lịch tính từ ngày thả ngao giống ra bãi, bắt đầu thu sau khoảng 16–18 tháng. Ngao tự lọc thức ăn trong nước nên không phải cho ăn.',
    sources: [book('Hướng dẫn kỹ thuật nuôi trồng thuỷ sản, tập 1', 505)],
    stages: [
      {
        name: 'Ngao nhỏ',
        tasks: [
          task(
            'check',
            [0, 2, 118],
            'Đi xem bãi, gom ngao dạt',
            'Sau mỗi con nước, gom ngao giống bị đánh vào bờ thả lại chỗ nước sâu; xem lưới vây, cọc, địch hại.',
          ),
          task(
            'water_quality_check',
            [3, 7, 115],
            'Đo nước bãi ngao',
            CLAM_WATER_NOTE,
          ),
          task(
            'check',
            [30, 30, 90],
            'Vệ sinh lưới vây, san ngao',
            CLAM_NET_NOTE,
          ),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'check',
            [120, 3, 507],
            'Đi xem bãi ngao',
            'Xem lưới vây, cọc, chỗ trũng đọng nước và ngao chết; nhặt vỏ ngao chết. Nắng gắt lúc bãi phơi lâu thì phun nước làm mát.',
          ),
          task(
            'water_quality_check',
            [122, 7, 507],
            'Đo nước bãi ngao',
            CLAM_WATER_NOTE,
          ),
          task(
            'check',
            [121, 30, 481],
            'Vệ sinh lưới vây, san ngao',
            CLAM_NET_NOTE,
          ),
          task('harvest', 510, 'Thu hoạch ngao', HARVEST_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(525),
    code: 'care.ca-tra.v1',
    name: 'Cá tra',
    domain: 'AQUA',
    speciesIds: ['AQUA_PANGASIUS'],
    speciesLabels: ['cá tra', 'cá ba sa', 'cá basa'],
    excludeLabels: ['giống'],
    basis:
      'Lịch tính từ ngày thả cá giống vào ao, thu sau khoảng 6–7 tháng. Ở miền Bắc nên thả tháng 3–4 và thu tháng 9–11 để tránh rét.',
    sources: [
      book('Hướng dẫn kỹ thuật nuôi trồng thuỷ sản, tập 1', 505),
      'Tiêu chuẩn ngành 28TCN 213:2004 nuôi thâm canh cá tra (thời vụ miền Bắc): https://thuvienphapluat.vn/TCVN/Nong-nghiep/28-TCN-213-2004-quy-trinh-ky-thuat-nuoi-tham-canh-ca-tra-903771.aspx',
    ],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'water_quality_check',
            0,
            'Kiểm tra nước ao khi thả cá',
            POND_NOTE,
          ),
          task(
            'feeding',
            [2, 1, 29],
            'Cho cá ăn 2 lần, xem ao',
            'Bắt đầu cho ăn sau khi thả 2–3 ngày, vào 8–9 giờ và 16–17 giờ; 5 ngày đầu khoảng 1–2% trọng lượng đàn rồi tăng theo sức ăn.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [14, 14, 28],
            'Thay nước ao',
            WATER_CHANGE_NOTE,
          ),
          task('water_quality_check', 16, 'Rải vôi ổn định nước ao', LIME_NOTE),
          task('weighing', 23, 'Chài mẫu, cân thử', SAMPLE_NOTE),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [30, 1, 59],
            'Cho cá ăn 2 lần, xem ao',
            'Cho ăn 8–9 giờ và 16–17 giờ, theo sức ăn và thời tiết; xem cá nổi đầu, cá bỏ ăn.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [33, 5, 58],
            'Thay nước ao',
            'Tháng thứ hai thay 1–2 lần mỗi tuần, mỗi lần khoảng 20–30% nước.',
          ),
          task(
            'water_quality_check',
            [31, 15, 46],
            'Rải vôi ổn định nước ao',
            LIME_NOTE,
          ),
          task('weighing', [38, 15, 53], 'Chài mẫu, cân thử', SAMPLE_NOTE),
        ],
      },
      {
        name: 'Nuôi thương phẩm',
        tasks: [
          task(
            'feeding',
            [60, 1, 198],
            'Cho cá ăn 2 lần, xem ao',
            'Cho ăn 8–9 giờ và 16–17 giờ, theo sức ăn và thời tiết; xem cá nổi đầu, cá bỏ ăn.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [60, 3, 198],
            'Thay nước ao',
            'Từ tháng thứ ba cứ 2–3 ngày thay một lần, mỗi lần khoảng 30–50% nước.',
          ),
          task(
            'water_quality_check',
            [61, 15, 196],
            'Rải vôi ổn định nước ao',
            LIME_NOTE,
          ),
          task('weighing', [68, 15, 188], 'Chài mẫu, cân thử', SAMPLE_NOTE),
          task(
            'check',
            [75, 30, 165],
            'Hút bùn đáy ao',
            'Cả vụ hút 3–4 lần, tùy lượng bùn và thức ăn thừa.',
          ),
          task(
            'harvest',
            200,
            'Thu hoạch cá tra',
            `Ngừng cho ăn trước 1–2 ngày. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(526),
    code: 'care.ca-ro-dong.v1',
    name: 'Cá rô đồng',
    domain: 'AQUA',
    speciesIds: ['AQUA_CLIMBING_PERCH'],
    speciesLabels: ['cá rô đồng', 'rô đồng'],
    excludeLabels: ['giống'],
    basis: 'Lịch tính từ ngày thả cá giống vào ao, thu sau khoảng 4–5 tháng.',
    sources: [book('Làm giàu từ chăn nuôi', 296)],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 29],
            'Cho cá ăn sáng và chiều mát',
            FEED_TRAY_NOTE,
            '06:30',
          ),
          task(
            'water_quality_check',
            [3, 7, 24],
            'Kiểm tra nước ao',
            POND_NOTE,
          ),
          task(
            'water_quality_check',
            [12, 12, 24],
            'Thay nước ao',
            WATER_CHANGE_NOTE,
          ),
          task('weighing', 28, 'Chài mẫu, cân thử', SAMPLE_NOTE),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [30, 1, 133],
            'Cho cá ăn sáng và chiều mát',
            FEED_TRAY_NOTE,
            '06:30',
          ),
          task(
            'water_quality_check',
            [36, 12, 132],
            'Thay nước ao',
            'Ao xa nguồn nước thì 10–15 ngày thay khoảng nửa ao; gần nguồn thì thay theo con nước.',
          ),
          task(
            'water_quality_check',
            [31, 7, 129],
            'Kiểm tra nước ao',
            POND_NOTE,
          ),
          task('weighing', [42, 14, 126], 'Chài mẫu, cân thử', SAMPLE_NOTE),
          task(
            'harvest',
            135,
            'Thu hoạch cá rô đồng',
            `Ngừng cho ăn trước 1–2 ngày. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(527),
    code: 'care.ca-tre.v1',
    name: 'Cá trê',
    domain: 'AQUA',
    speciesIds: ['AQUA_CATFISH'],
    speciesLabels: ['cá trê'],
    excludeLabels: ['giống'],
    basis:
      'Lịch tính từ ngày thả cá giống vào ao, thu tỉa sau khoảng 3 tháng và thu hết sau khoảng 4 tháng.',
    sources: [
      book('Công nghệ sinh học cho nông dân nuôi trồng thủy đặc sản', 136),
    ],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'water_quality_check',
            0,
            'Kiểm tra nước ao khi thả cá',
            POND_NOTE,
          ),
          task(
            'feeding',
            [1, 1, 29],
            'Cho cá ăn 2 lần, xem ao',
            CATFISH_FEED_NOTE,
            '06:30',
          ),
          task(
            'water_quality_check',
            [7, 7, 21],
            'Kiểm tra nước, thay nước nếu bẩn',
            POND_NOTE,
          ),
          task(
            'water_quality_check',
            [15, 15, 29],
            'Rải vôi khử trùng ao',
            LIME_NOTE,
          ),
          task('weighing', 28, 'Chài mẫu, cân thử', SAMPLE_NOTE),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [30, 1, 118],
            'Cho cá ăn 2 lần, xem ao',
            CATFISH_FEED_NOTE,
            '06:30',
          ),
          task(
            'water_quality_check',
            [30, 6, 114],
            'Thay nước ao',
            'Cứ 5–7 ngày thay khoảng 30% nước.',
          ),
          task(
            'water_quality_check',
            [45, 15, 105],
            'Rải vôi khử trùng ao',
            LIME_NOTE,
          ),
          task('weighing', [43, 14, 113], 'Chài mẫu, cân thử', SAMPLE_NOTE),
          task('harvest', 91, 'Thu tỉa cá trê lớn', HARVEST_NOTE, '06:30'),
          task(
            'harvest',
            120,
            'Thu hoạch cá trê',
            `Ngừng cho ăn trước 1–2 ngày. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(528),
    code: 'care.ca-loc.v1',
    name: 'Cá lóc',
    domain: 'AQUA',
    speciesIds: ['AQUA_SNAKEHEAD'],
    speciesLabels: ['cá lóc', 'cá quả', 'cá chuối'],
    excludeLabels: ['giống'],
    basis: 'Lịch tính từ ngày thả cá giống vào ao, thu sau khoảng 7–8 tháng.',
    sources: [book('Kỹ thuật nuôi thủy đặc sản nước ngọt, tập 1', 237)],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 59],
            'Cho cá ăn 2 lần, xem ao',
            SNAKEHEAD_FEED_NOTE,
            '06:30',
          ),
          task(
            'water_quality_check',
            [12, 12, 48],
            'Thay nước ao',
            SNAKEHEAD_WATER_NOTE,
          ),
          task(
            'water_quality_check',
            [15, 15, 45],
            'Rải vôi khử trùng ao',
            LIME_NOTE,
          ),
          task(
            'weighing',
            [14, 14, 56],
            'Chài mẫu, cân thử',
            'Tách cá to, cá nhỏ nuôi riêng để cá không ăn lẫn nhau; cân thử để chỉnh thức ăn.',
          ),
        ],
      },
      {
        name: 'Nuôi thương phẩm',
        tasks: [
          task(
            'feeding',
            [60, 1, 223],
            'Cho cá ăn 2 lần, xem ao',
            SNAKEHEAD_FEED_NOTE,
            '06:30',
          ),
          task(
            'water_quality_check',
            [62, 12, 218],
            'Thay nước ao',
            SNAKEHEAD_WATER_NOTE,
          ),
          task(
            'water_quality_check',
            [60, 15, 210],
            'Rải vôi khử trùng ao',
            LIME_NOTE,
          ),
          task('weighing', [71, 30, 221], 'Chài mẫu, cân thử', SAMPLE_NOTE),
          task(
            'harvest',
            225,
            'Thu hoạch cá lóc',
            `Ngừng cho ăn trước 1–2 ngày. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(529),
    code: 'care.luon.v1',
    name: 'Lươn',
    domain: 'AQUA',
    speciesIds: ['AQUA_EEL'],
    speciesLabels: ['lươn'],
    excludeLabels: ['giống'],
    basis:
      'Lịch tính từ ngày thả lươn giống cỡ 50–60 con/kg vào bể, thu sau khoảng 5–6 tháng. Giống lớn hơn thì thu sớm hơn.',
    sources: [
      book('Hướng dẫn kỹ thuật nuôi trồng thủy sản, tập 2', 291),
      book('Công nghệ sinh học cho nông dân nuôi trồng thủy đặc sản', 136),
    ],
    stages: [
      {
        name: 'Làm quen',
        tasks: [
          task(
            'check',
            [0, 1, 2],
            'Xem lươn mới thả',
            'Hai, ba ngày đầu chưa cho ăn để lươn quen bể; vớt con yếu, con chết.',
          ),
          task(
            'feeding',
            [3, 1, 29],
            'Cho lươn ăn chiều tối, vớt thức ăn thừa',
            'Cho ăn đúng chỗ, bắt đầu bằng trùn quế, khoảng 3–4% trọng lượng lươn; không dùng thức ăn ôi.',
            '16:00',
          ),
          task(
            'water_quality_check',
            [7, 7, 28],
            'Thay nước bể lươn',
            'Tháng đầu mỗi tuần thay một lần; nước thay phải sạch, cùng nhiệt độ.',
          ),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [30, 1, 163],
            'Cho lươn ăn chiều tối, vớt thức ăn thừa',
            'Từ tháng thứ hai chuyển dần sang cá, ốc xay; mùa nóng tăng lên khoảng 5–8% trọng lượng lươn.',
            '16:00',
          ),
          task(
            'water_quality_check',
            [35, 7, 56],
            'Thay nước bể lươn',
            'Mỗi tuần thay một lần; nước thay phải sạch, cùng nhiệt độ.',
          ),
          task(
            'water_quality_check',
            [60, 4, 160],
            'Thay nước bể lươn',
            'Từ tháng thứ ba cứ 4 ngày thay một lần, mỗi lần không quá 70% nước.',
          ),
          task(
            'water_quality_check',
            [33, 14, 159],
            'Rải vôi khử trùng bể',
            LIME_NOTE,
          ),
          task(
            'weighing',
            [43, 30, 133],
            'Chài mẫu, cân thử',
            'Xem lươn lớn đều không, tách con to và con nhỏ.',
          ),
          task(
            'harvest',
            165,
            'Thu hoạch lươn',
            `Ngừng cho ăn trước 1–2 ngày. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(530),
    code: 'care.ech.v1',
    name: 'Ếch',
    domain: 'AQUA',
    speciesIds: ['AQUA_FROG'],
    speciesLabels: ['ếch'],
    excludeLabels: ['giống'],
    basis:
      'Lịch tính từ ngày thả ếch giống cỡ 5–10 g, thu sau khoảng 3–4 tháng.',
    sources: [book('Hướng dẫn kỹ thuật nuôi trồng thủy sản, tập 2', 291)],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 29],
            'Cho ếch ăn 3–4 lần',
            'Chiều tối cho ăn gấp 2–3 lần ban ngày; vớt thức ăn thừa.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [0, 1, 29],
            'Thay nước bể ếch, dọn thức ăn thừa',
            FROG_WATER_NOTE,
          ),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [30, 1, 102],
            'Cho ếch ăn 2–3 lần',
            'Từ tháng thứ ba còn 2 lần mỗi ngày, chiều tối cho ăn nhiều hơn; vớt thức ăn thừa.',
            '06:30',
          ),
          task(
            'water_quality_check',
            [30, 1, 104],
            'Thay nước bể ếch, dọn thức ăn thừa',
            FROG_WATER_NOTE,
          ),
          task(
            'weighing',
            [30, 14, 100],
            'Chài mẫu, cân thử',
            'Xem ếch lớn đều không, tách con to và con nhỏ để khỏi ăn lẫn nhau.',
          ),
          task(
            'harvest',
            105,
            'Thu hoạch ếch',
            `Ngừng cho ăn trước 1–2 ngày. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(531),
    code: 'care.ba-ba.v1',
    name: 'Ba ba thịt',
    domain: 'AQUA',
    speciesIds: ['AQUA_SOFT_SHELL_TURTLE'],
    speciesLabels: ['ba ba'],
    excludeLabels: ['giống', 'đẻ', 'sinh sản', 'trứng'],
    basis:
      'Lịch tính từ ngày thả ba ba giống cỡ 100–200 g, thu sau khoảng 8–10 tháng. Miền Bắc nên thả tháng 3–4; trời dưới 18°C ba ba ngừng ăn.',
    sources: [
      book('Hỏi - đáp về kỹ thuật VAC (vườn, ao chuồng)', 495),
      book('Kỹ thuật nuôi thủy đặc sản nước ngọt, tập 2', 238),
    ],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 59],
            'Cho ba ba ăn 1–2 lần, xem bờ rào',
            TURTLE_FEED_NOTE,
            '06:30',
          ),
          task(
            'water_quality_check',
            [4, 7, 53],
            'Kiểm tra nước, dọn chỗ ăn',
            POND_NOTE,
          ),
        ],
      },
      {
        name: 'Nuôi thương phẩm',
        tasks: [
          task(
            'feeding',
            [60, 1, 268],
            'Cho ba ba ăn 1–2 lần, xem bờ rào',
            TURTLE_FEED_NOTE,
            '06:30',
          ),
          task(
            'water_quality_check',
            [60, 7, 263],
            'Kiểm tra nước, dọn chỗ ăn',
            POND_NOTE,
          ),
          task(
            'weighing',
            [61, 60, 241],
            'Chài mẫu, cân thử',
            'Xem ba ba lớn đều không, có vết loét không; tách con to và con nhỏ.',
          ),
          task('harvest', 270, 'Thu hoạch ba ba', HARVEST_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(532),
    code: 'care.ca-tram-co.v1',
    name: 'Cá trắm cỏ',
    domain: 'AQUA',
    speciesIds: ['AQUA_GRASS_CARP'],
    speciesLabels: ['cá trắm cỏ', 'trắm cỏ'],
    excludeLabels: ['giống'],
    basis:
      'Lịch tính từ ngày thả cá giống cỡ 8–10 cm vào ao, thu tỉa sau 5–6 tháng, thu hết sau khoảng 10–12 tháng.',
    sources: [
      book('Công nghệ sinh học cho nông dân nuôi trồng thủy đặc sản', 136),
    ],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 59],
            'Cho cá ăn cỏ, xem ao buổi sáng',
            GRASS_CARP_FEED_NOTE,
            '06:30',
          ),
          task(
            'water_quality_check',
            [4, 7, 53],
            'Kiểm tra nước ao',
            POND_NOTE,
          ),
          task('weighing', [30, 29, 59], 'Chài mẫu, cân thử', SAMPLE_NOTE),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [60, 1, 328],
            'Cho cá ăn cỏ, xem ao buổi sáng',
            GRASS_CARP_FEED_NOTE,
            '06:30',
          ),
          task(
            'water_quality_check',
            [60, 7, 326],
            'Kiểm tra nước ao',
            POND_NOTE,
          ),
          task('weighing', [89, 30, 299], 'Chài mẫu, cân thử', SAMPLE_NOTE),
          task(
            'harvest',
            165,
            'Thu tỉa cá trắm lớn, thả bù cá giống',
            `Ghi lại số con và số kg đã thu, đã thả bù. ${HARVEST_NOTE}`,
            '06:30',
          ),
          task(
            'harvest',
            330,
            'Thu hoạch cá trắm cỏ',
            `Ngừng cho ăn trước 1–2 ngày. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
  template({
    id: templateId(533),
    code: 'care.ca-dieu-hong.v1',
    name: 'Cá diêu hồng',
    domain: 'AQUA',
    speciesIds: ['AQUA_RED_TILAPIA'],
    speciesLabels: ['cá diêu hồng', 'diêu hồng', 'điêu hồng', 'rô phi đỏ'],
    excludeLabels: ['giống'],
    basis:
      'Lịch tính từ ngày thả cá giống, thu sau khoảng 4–6 tháng; mùa hè cá lớn nhanh hơn mùa đông.',
    sources: [book('Kỹ thuật nuôi thủy đặc sản nước ngọt, tập 2', 238)],
    stages: [
      {
        name: 'Mới thả',
        tasks: [
          task(
            'feeding',
            [0, 1, 29],
            'Cho cá ăn 3 lần, xem ao hoặc lồng',
            RED_TILAPIA_FEED_NOTE,
            '06:30',
          ),
          task('water_quality_check', [3, 7, 24], 'Kiểm tra nước', POND_NOTE),
          task('weighing', [14, 14, 28], 'Chài mẫu, cân thử', SAMPLE_NOTE),
        ],
      },
      {
        name: 'Nuôi lớn',
        tasks: [
          task(
            'feeding',
            [30, 1, 163],
            'Cho cá ăn 3 lần, xem ao hoặc lồng',
            RED_TILAPIA_FEED_NOTE,
            '06:30',
          ),
          task('water_quality_check', [31, 7, 157], 'Kiểm tra nước', POND_NOTE),
          task('weighing', [42, 14, 154], 'Chài mẫu, cân thử', SAMPLE_NOTE),
          task(
            'harvest',
            165,
            'Thu hoạch cá diêu hồng',
            `Ngừng cho ăn trước 1–2 ngày. ${HARVEST_NOTE}`,
            '06:30',
          ),
        ],
      },
    ],
  }),
];
