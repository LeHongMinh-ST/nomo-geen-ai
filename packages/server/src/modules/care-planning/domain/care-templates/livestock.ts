import {
  book,
  SELL_NOTE,
  type SeedCareTemplate,
  task,
  template,
  templateId,
  VACCINE_NOTE,
} from './template.js';

const BARN_NOTE =
  'Giữ nền khô, rửa máng ăn máng uống; mỗi tuần sát trùng chuồng và xung quanh một lần.';
const COW_NOTE =
  'Rửa máng ăn máng uống, giữ nền khô; xem phân, chân móng và mức ăn. Trời lạnh thì chỉ chải, không tắm.';
const WEIGH_NOTE =
  'Cân một số con đại diện, so với lần trước để chỉnh thức ăn.';
const DEWORM_NOTE =
  'Dùng thuốc theo nhãn hoặc theo thú y; ghi lại thời gian ngưng thuốc.';

export const LIVESTOCK_TEMPLATES: SeedCareTemplate[] = [
  template({
    id: templateId(503),
    code: 'care.ga-thit.v1',
    name: 'Gà thịt thả vườn',
    version: 2,
    domain: 'LIVESTOCK',
    speciesIds: ['LIVESTOCK_CHICKEN'],
    speciesLabels: ['gà', 'gà thịt'],
    excludeLabels: ['đẻ', 'trứng', 'giống', 'tây', 'sao', 'lôi'],
    basis:
      'Lịch cho gà thịt thả vườn, tính theo ngày tuổi từ lúc gà 1 ngày tuổi, xuất bán khoảng 4 tháng. Nếu lúc bắt đầu nuôi gà đã lớn hơn, bạn sửa ngày bắt đầu thành ngày gà nở.',
    sources: [
      'Sở Nông nghiệp và Môi trường Lạng Sơn, kỹ thuật chăn nuôi gia cầm: https://sonnmt.langson.gov.vn/upload/105376/fck/stnmtls/KT%20ch%C4%83n%20nu%C3%B4i%20gia%20c%E1%BA%A7m.docx',
    ],
    stages: [
      {
        name: 'Úm gà',
        tasks: [
          task(
            'feeding',
            [0, 1, 20],
            'Cho gà con ăn, thay nước, xem nhiệt độ úm',
            'Chia nhiều bữa, thay nước 2–3 lần mỗi ngày. Gà tụ sát đèn là lạnh, tản xa đèn là nóng. Con ủ rũ thì tách riêng.',
            '06:30',
          ),
          task('vaccination', 0, 'Vắc-xin Marek', VACCINE_NOTE),
          task(
            'vaccination',
            5,
            'Vắc-xin Newcastle và viêm phế quản lần 1',
            VACCINE_NOTE,
          ),
          task(
            'check',
            [7, 7, 14],
            'Dọn và sát trùng chuồng',
            'Sát trùng chuồng và xung quanh mỗi tuần, tránh máng ăn máng uống; giữ nền khô.',
          ),
          task('vaccination', 11, 'Vắc-xin Gumboro lần 1', VACCINE_NOTE),
          task('vaccination', 19, 'Vắc-xin Newcastle lần 2', VACCINE_NOTE),
        ],
      },
      {
        name: 'Gà choai',
        tasks: [
          task(
            'feeding',
            [21, 1, 59],
            'Cho gà ăn, thay nước, xem đàn',
            'Kiểm tra máng, bỏ thức ăn thừa, thay nước 2–3 lần mỗi ngày; thêm rau xanh.',
            '06:30',
          ),
          task(
            'check',
            [21, 7, 56],
            'Dọn và sát trùng chuồng',
            'Sát trùng chuồng và xung quanh mỗi tuần, tránh máng ăn máng uống; giữ nền khô.',
          ),
          task('vaccination', 29, 'Vắc-xin Gumboro lần 2', VACCINE_NOTE),
          task(
            'weighing',
            [30, 14, 58],
            'Cân mẫu đàn gà',
            'Cân khoảng 10% số gà để tính cân nặng trung bình.',
          ),
          task(
            'vaccination',
            38,
            'Vắc-xin Newcastle và viêm phế quản nhắc lại',
            VACCINE_NOTE,
          ),
        ],
      },
      {
        name: 'Nuôi thịt',
        tasks: [
          task(
            'feeding',
            [60, 1, 119],
            'Cho gà ăn, thay nước, xem đàn',
            'Kiểm tra máng, bỏ thức ăn thừa, thay nước 2–3 lần mỗi ngày; thêm rau xanh.',
            '06:30',
          ),
          task(
            'check',
            [63, 7, 112],
            'Dọn và sát trùng chuồng',
            'Sát trùng chuồng và xung quanh mỗi tuần, tránh máng ăn máng uống; giữ nền khô.',
          ),
          task('vaccination', 64, 'Vắc-xin cúm gia cầm', VACCINE_NOTE),
          task(
            'weighing',
            [72, 14, 114],
            'Cân mẫu đàn gà',
            'Cân khoảng 10% số gà để tính cân nặng trung bình.',
          ),
          task('vaccination', 83, 'Vắc-xin Newcastle và đậu gà', VACCINE_NOTE),
          task('harvest', 120, 'Xuất bán gà', SELL_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(508),
    code: 'care.vit-thit.v1',
    name: 'Vịt thịt',
    domain: 'LIVESTOCK',
    speciesIds: ['LIVESTOCK_DUCK'],
    speciesLabels: ['vịt', 'vịt thịt'],
    excludeLabels: ['đẻ', 'trứng', 'giống', 'xiêm'],
    basis:
      'Lịch cho vịt thịt, tính theo ngày tuổi từ lúc vịt 1 ngày tuổi, xuất bán khoảng 2 tháng. Nếu lúc bắt đầu nuôi vịt đã lớn hơn, bạn sửa ngày bắt đầu thành ngày vịt nở.',
    sources: [
      'Chăn nuôi thú y: https://channuoithuy.com.vn/cach-tiem-vac-xin-cho-vit/',
      'Vinoda, lịch vắc-xin vịt thịt: https://vinoda.vn/blogs/ky-thuat-chan-nuoi/lich-tiem-phong-vaccine-cho-vit',
    ],
    stages: [
      {
        name: 'Úm vịt',
        tasks: [
          task(
            'feeding',
            [0, 1, 20],
            'Cho vịt con ăn, thay nước, xem nhiệt độ úm',
            'Chia nhiều bữa, nước sạch luôn có sẵn. Vịt tụ đống là lạnh, tản xa đèn là nóng. Con ủ rũ thì tách riêng.',
            '06:30',
          ),
          task('vaccination', 0, 'Vắc-xin viêm gan vịt', VACCINE_NOTE),
          task(
            'check',
            [6, 7, 20],
            'Dọn chuồng, thay chất độn',
            'Giữ nền khô, sát trùng chuồng và xung quanh mỗi tuần.',
          ),
          task('vaccination', 9, 'Vắc-xin dịch tả vịt lần 1', VACCINE_NOTE),
          task('vaccination', 14, 'Vắc-xin cúm gia cầm lần 1', VACCINE_NOTE),
        ],
      },
      {
        name: 'Nuôi thịt',
        tasks: [
          task(
            'feeding',
            [21, 1, 59],
            'Cho vịt ăn, thay nước, xem đàn',
            'Kiểm tra máng, bỏ thức ăn thừa, thay nước sạch; con ủ rũ thì tách riêng.',
            '06:30',
          ),
          task(
            'check',
            [27, 7, 55],
            'Dọn chuồng, thay chất độn',
            'Giữ nền khô, sát trùng chuồng và xung quanh mỗi tuần.',
          ),
          task(
            'weighing',
            [28, 14, 56],
            'Cân mẫu đàn vịt',
            'Cân một số con đại diện để theo dõi tăng trọng.',
          ),
          task('vaccination', 38, 'Vắc-xin dịch tả vịt lần 2', VACCINE_NOTE),
          task('vaccination', 44, 'Vắc-xin cúm gia cầm lần 2', VACCINE_NOTE),
          task('harvest', 60, 'Xuất bán vịt', SELL_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(509),
    code: 'care.lon-thit.v1',
    name: 'Lợn thịt',
    domain: 'LIVESTOCK',
    speciesIds: ['LIVESTOCK_PIG'],
    speciesLabels: ['lợn', 'heo', 'lợn thịt', 'heo thịt'],
    excludeLabels: ['nái', 'giống', 'đực'],
    basis:
      'Lịch cho lợn thịt, tính từ ngày nhập lợn con vừa cai sữa (khoảng 4 tuần tuổi), xuất chuồng sau khoảng 5 tháng. Nếu nhập lợn lớn hơn, bạn hỏi nơi bán lợn đã tiêm những mũi nào.',
    sources: [
      'Sở Nông nghiệp và Môi trường Lạng Sơn, kỹ thuật chăn nuôi lợn: https://sonnmt.langson.gov.vn/upload/105376/fck/stnmtls/KT%20ch%C4%83n%20nu%C3%B4i%20l%E1%BB%A3n.docx',
      'Trung tâm Khuyến nông Lâm Đồng, kỹ thuật chăn nuôi heo: https://khuyennong.lamdong.gov.vn/UpLoaded/files/2025/Ky%20thuat%20Chan%20nuoi%20heo.doc',
    ],
    stages: [
      {
        name: 'Sau cai sữa',
        tasks: [
          task(
            'feeding',
            [0, 1, 29],
            'Cho lợn con ăn 3 bữa, xem đàn',
            'Tăng thức ăn từ từ để tránh tiêu chảy, đổi cám dần trong vài ngày; nước sạch luôn có sẵn, giữ ấm chuồng.',
            '06:30',
          ),
          task(
            'check',
            [3, 7, 24],
            'Dọn rửa, sát trùng chuồng',
            'Giữ chuồng khô, sạch; sát trùng định kỳ.',
          ),
          task('vaccination', 7, 'Vắc-xin dịch tả lợn cổ điển', VACCINE_NOTE),
          task(
            'inject',
            14,
            'Tẩy giun sán lần 1',
            'Dùng thuốc theo nhãn hoặc theo thú y; ghi lại thời gian ngưng thuốc.',
          ),
        ],
      },
      {
        name: 'Lợn choai',
        tasks: [
          task(
            'feeding',
            [30, 1, 74],
            'Cho lợn ăn 3 bữa, xem đàn',
            'Lượng thức ăn theo cân nặng, thêm rau xanh; con bỏ ăn thì tách riêng.',
            '06:30',
          ),
          task(
            'vaccination',
            30,
            'Vắc-xin tụ huyết trùng, nhắc dịch tả lợn',
            VACCINE_NOTE,
          ),
          task(
            'check',
            [31, 7, 73],
            'Dọn rửa, sát trùng chuồng',
            'Giữ chuồng khô, sạch; sát trùng định kỳ.',
          ),
          task(
            'weighing',
            [34, 30, 64],
            'Cân mẫu lợn',
            'Cân một số con đại diện để chỉnh lượng thức ăn.',
          ),
          task(
            'vaccination',
            39,
            'Vắc-xin lở mồm long móng',
            `${VACCINE_NOTE} Hỏi thêm về vắc-xin dịch tả lợn châu Phi.`,
          ),
        ],
      },
      {
        name: 'Vỗ béo',
        tasks: [
          task(
            'feeding',
            [75, 1, 149],
            'Cho lợn ăn 2 bữa, xem đàn',
            'Lợn trên 40 kg ăn 2 bữa; nước uống đầy đủ, nắng nóng thì tắm mát.',
            '06:30',
          ),
          task(
            'inject',
            78,
            'Tẩy giun sán lần 2',
            'Dùng thuốc theo nhãn hoặc theo thú y; ghi lại thời gian ngưng thuốc.',
          ),
          task(
            'check',
            [80, 7, 143],
            'Dọn rửa, sát trùng chuồng',
            'Giữ chuồng khô, sạch; sát trùng định kỳ.',
          ),
          task(
            'weighing',
            [95, 25, 145],
            'Cân mẫu lợn',
            'Cân một số con đại diện để chỉnh thức ăn và tính ngày bán.',
          ),
          task('harvest', 150, 'Xuất chuồng lợn', SELL_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(510),
    code: 'care.bo-vo-beo.v1',
    name: 'Bò thịt vỗ béo',
    domain: 'LIVESTOCK',
    speciesIds: ['LIVESTOCK_CATTLE'],
    speciesLabels: ['bò', 'bò thịt'],
    excludeLabels: ['sữa', 'sinh sản', 'giống', 'cái', 'bê'],
    basis:
      'Lịch cho một đợt vỗ béo bò thịt khoảng 90 ngày, tính từ ngày bắt đầu vỗ béo. Lịch này không dùng cho bò sữa, bò sinh sản hoặc bê.',
    sources: [
      'Cục Chăn nuôi, Quyết định 294/QĐ-CN-MTCN năm 2020 (vỗ béo 50–90 ngày): https://thuvienphapluat.vn/van-ban/Linh-vuc-khac/Quyet-dinh-294-QD-CN-MTCN-2020-ky-thuat-vo-beo-bo-truoc-khi-giet-thit-481502.aspx',
      'Trung tâm Khuyến nông Quảng Trị: https://khuyennong.quangtri.gov.vn/tai-lieu-khuyen-nong/huong-dan-ky-thuat-chan-nuoi-bo-tham-canh-trong-nong-ho-679.html',
    ],
    stages: [
      {
        name: 'Làm quen thức ăn',
        tasks: [
          task(
            'feeding',
            [0, 1, 17],
            'Cho bò ăn cỏ, tập ăn thức ăn tinh',
            'Tăng thức ăn tinh từ từ trong 15–20 ngày để bò quen; cỏ và nước sạch luôn có sẵn.',
            '06:30',
          ),
          task(
            'weighing',
            1,
            'Cân bò đầu kỳ',
            'Cân hoặc đo vòng ngực để chia khẩu phần và so sánh về sau.',
          ),
          task(
            'inject',
            3,
            'Tẩy giun sán, ve rận',
            'Dùng thuốc theo nhãn hoặc theo thú y; ghi lại thời gian ngưng thuốc.',
          ),
          task(
            'check',
            [6, 7, 13],
            'Tắm chải bò, dọn chuồng',
            'Rửa máng ăn máng uống, giữ nền khô; xem phân, chân móng và mức ăn.',
          ),
          task(
            'vaccination',
            10,
            'Vắc-xin tụ huyết trùng, lở mồm long móng',
            `${VACCINE_NOTE} Bỏ qua nếu bò đã tiêm trong 6 tháng gần đây.`,
          ),
        ],
      },
      {
        name: 'Vỗ béo',
        tasks: [
          task(
            'feeding',
            [18, 1, 89],
            'Cho bò ăn thức ăn tinh và cỏ',
            'Chia nhiều bữa, giữ giờ ăn cố định; nước sạch cả ban đêm. Bò bỏ ăn thì giảm thức ăn tinh và gọi thú y.',
            '06:30',
          ),
          task(
            'check',
            [20, 7, 83],
            'Tắm chải bò, dọn chuồng',
            'Rửa máng ăn máng uống, giữ nền khô; xem phân, chân móng và mức ăn.',
          ),
          task(
            'weighing',
            [30, 30, 60],
            'Cân bò',
            'So với lần trước để chỉnh khẩu phần.',
          ),
          task('harvest', 90, 'Xuất bán bò', SELL_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(517),
    code: 'care.ngan-thit.v1',
    name: 'Ngan thịt',
    domain: 'LIVESTOCK',
    speciesIds: ['LIVESTOCK_MUSCOVY_DUCK'],
    speciesLabels: ['ngan', 'vịt xiêm'],
    excludeLabels: ['đẻ', 'trứng', 'giống', 'sinh sản'],
    basis:
      'Lịch cho ngan thịt, tính từ lúc ngan 1 ngày tuổi; ngan mái bán lúc 70–77 ngày, ngan trống khoảng 84 ngày. Nếu lúc bắt đầu nuôi ngan đã lớn hơn, bạn sửa ngày bắt đầu thành ngày ngan nở.',
    sources: [book('Kiến thức cơ bản về chăn nuôi gia cầm', 139)],
    stages: [
      {
        name: 'Úm ngan',
        tasks: [
          task(
            'feeding',
            [0, 1, 27],
            'Cho ngan con ăn 5–6 bữa, thay nước, xem nhiệt độ úm',
            'Ăn tự do. Nhiệt độ úm khoảng 32–35°C tuần đầu rồi giảm dần còn 26–28°C ở tuần thứ tư. Tuần đầu cho uống nước đun sôi để nguội.',
            '06:30',
          ),
          task('check', [2, 2, 26], 'Dọn chuồng, thay chất độn', BARN_NOTE),
          task(
            'check',
            7,
            'Hỏi thú y lịch vắc-xin cho đàn ngan',
            'Hỏi rõ ngày tiêm dịch tả vịt và cúm gia cầm ở vùng của bạn; lịch này chưa ghi ngày hai mũi đó.',
          ),
        ],
      },
      {
        name: 'Ngan dò',
        tasks: [
          task(
            'feeding',
            [28, 1, 55],
            'Cho ngan ăn, thay nước, xem đàn',
            'Cho ăn theo khẩu phần, rửa sạch rau xanh; con ủ rũ thì tách riêng.',
            '06:30',
          ),
          task('check', [28, 3, 55], 'Dọn chuồng, thay chất độn', BARN_NOTE),
          task('weighing', [29, 14, 43], 'Cân mẫu đàn ngan', WEIGH_NOTE),
          task('vaccination', 40, 'Vắc-xin tụ huyết trùng', VACCINE_NOTE),
        ],
      },
      {
        name: 'Vỗ béo',
        tasks: [
          task(
            'feeding',
            [56, 1, 83],
            'Cho ngan ăn vỗ béo, thay nước, xem đàn',
            'Tăng thức ăn dần, dùng ngô và đỗ tương nấu chín; buổi sáng cho ngan ra sân vận động.',
            '06:30',
          ),
          task('check', [58, 3, 82], 'Dọn chuồng, thay chất độn', BARN_NOTE),
          task('weighing', [57, 14, 71], 'Cân mẫu đàn ngan', WEIGH_NOTE),
          task('harvest', 75, 'Xuất bán ngan mái', SELL_NOTE, '06:30'),
          task('harvest', 84, 'Xuất bán ngan trống', SELL_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(518),
    code: 'care.ngong-thit.v1',
    name: 'Ngỗng thịt',
    domain: 'LIVESTOCK',
    speciesIds: ['LIVESTOCK_GOOSE'],
    speciesLabels: ['ngỗng'],
    excludeLabels: ['đẻ', 'trứng', 'giống', 'sinh sản'],
    basis:
      'Lịch cho ngỗng thịt chăn thả, tính từ lúc ngỗng 1 ngày tuổi, bán khoảng 75–90 ngày. Nếu lúc bắt đầu nuôi ngỗng đã lớn hơn, bạn sửa ngày bắt đầu thành ngày ngỗng nở.',
    sources: [book('Kiến thức cơ bản về chăn nuôi gia cầm', 139)],
    stages: [
      {
        name: 'Gột ngỗng con',
        tasks: [
          task(
            'feeding',
            [0, 1, 4],
            'Cho ngỗng con ăn rau non, thay nước, giữ ấm',
            'Rau thái nhỏ trộn ít cám, chia nhiều chỗ để khỏi tranh nhau; giữ ấm khoảng 32°C những ngày đầu, chưa đưa đi chăn.',
            '06:30',
          ),
          task(
            'feeding',
            [5, 1, 14],
            'Chăn ngỗng gần nhà, cho ăn thêm',
            'Chọn bãi bằng, nhiều cỏ non, gần chuồng; trời lạnh hoặc mưa thì giữ trong chuồng.',
            '06:30',
          ),
          task('check', [3, 3, 12], 'Dọn chuồng, thay chất độn', BARN_NOTE),
          task(
            'check',
            7,
            'Hỏi thú y lịch vắc-xin cho đàn ngỗng',
            'Hỏi rõ các mũi cần tiêm và ngày tiêm ở vùng của bạn; lịch này chưa ghi ngày tiêm.',
          ),
          task('weighing', [8, 6, 14], 'Cân mẫu ngỗng con', WEIGH_NOTE),
        ],
      },
      {
        name: 'Chăn thả',
        tasks: [
          task(
            'feeding',
            [15, 1, 55],
            'Thả ngỗng ăn cỏ, chiều cho ăn thêm',
            'Ngỗng đã đi ăn tự do được. Chiều về còn đói thì cho thêm thóc, ngô; giữ ngỗng khỏi ruộng mới phun thuốc.',
            '06:30',
          ),
          task('check', [17, 7, 52], 'Dọn và sát trùng chuồng', BARN_NOTE),
          task('weighing', [21, 7, 28], 'Cân mẫu đàn ngỗng', WEIGH_NOTE),
        ],
      },
      {
        name: 'Vỗ béo',
        tasks: [
          task(
            'feeding',
            [56, 1, 77],
            'Cho ngỗng ăn vỗ béo, thay nước',
            'Tăng dần ngô, cám, khoai và hạt đậu nấu chín; bớt chăn thả xa.',
            '06:30',
          ),
          task('check', [59, 7, 73], 'Dọn và sát trùng chuồng', BARN_NOTE),
          task('weighing', [56, 14, 70], 'Cân mẫu đàn ngỗng', WEIGH_NOTE),
          task('harvest', 78, 'Xuất bán ngỗng', SELL_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(519),
    code: 'care.chim-tri-thit.v1',
    name: 'Chim trĩ thịt',
    domain: 'LIVESTOCK',
    speciesIds: ['LIVESTOCK_PHEASANT'],
    speciesLabels: ['chim trĩ', 'trĩ đỏ'],
    excludeLabels: ['đẻ', 'trứng', 'giống', 'sinh sản'],
    basis:
      'Lịch cho chim trĩ thịt, tính từ lúc chim 1 ngày tuổi, bán lúc khoảng 16 tuần. Nếu lúc bắt đầu nuôi chim đã lớn hơn, bạn sửa ngày bắt đầu thành ngày chim nở.',
    sources: [book('Làm giàu từ chăn nuôi', 296)],
    stages: [
      {
        name: 'Úm chim',
        tasks: [
          task(
            'feeding',
            [0, 1, 27],
            'Cho chim con ăn tự do, thay nước, xem nhiệt độ úm',
            'Bốn tuần đầu thắp đèn và cho ăn cả ngày đêm. Chim tụ sát đèn là lạnh, tản xa là nóng.',
            '06:30',
          ),
          task('check', [2, 3, 26], 'Dọn lồng úm, sát trùng', BARN_NOTE),
          task(
            'vaccination',
            [7, 14, 21],
            'Vắc-xin Newcastle trong thời gian úm',
            `Hai lần trong tháng đầu; ngày cụ thể hỏi thú y. ${VACCINE_NOTE}`,
          ),
        ],
      },
      {
        name: 'Chim dò',
        tasks: [
          task(
            'feeding',
            [28, 1, 62],
            'Cho chim ăn, thay nước, xem đàn',
            'Từ tuần thứ năm dùng máng to hơn. Con bị mổ hoặc hay mổ thì tách riêng 3–5 ngày.',
            '06:30',
          ),
          task(
            'check',
            28,
            'Cắt lông cánh, chuyển chuồng',
            'Cắt bớt lông cánh để chim không bay mất; trời ấm, khô ráo mới cho ra sân.',
          ),
          task('check', [29, 3, 62], 'Dọn chuồng, sát trùng', BARN_NOTE),
          task(
            'vaccination',
            45,
            'Vắc-xin Newcastle tháng thứ 2',
            VACCINE_NOTE,
          ),
          task('weighing', 42, 'Cân mẫu đàn chim', WEIGH_NOTE),
        ],
      },
      {
        name: 'Nuôi thịt',
        tasks: [
          task(
            'feeding',
            [63, 1, 111],
            'Cho chim ăn, thay nước, xem đàn',
            'Có thể trộn dần 10–20% thóc vào thức ăn; con bị mổ thì tách riêng.',
            '06:30',
          ),
          task('check', [65, 3, 110], 'Dọn chuồng, sát trùng', BARN_NOTE),
          task('weighing', [70, 14, 98], 'Cân mẫu đàn chim', WEIGH_NOTE),
          task('harvest', 112, 'Xuất bán chim trĩ', SELL_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(520),
    code: 'care.trau-vo-beo.v1',
    name: 'Trâu thịt vỗ béo',
    domain: 'LIVESTOCK',
    speciesIds: ['LIVESTOCK_BUFFALO'],
    speciesLabels: ['trâu', 'trâu thịt'],
    excludeLabels: ['sữa', 'sinh sản', 'giống', 'cái', 'nghé', 'cày', 'kéo'],
    basis:
      'Lịch cho một đợt vỗ béo trâu khoảng 3 tháng, tính từ ngày bắt đầu vỗ béo. Lịch này không dùng cho trâu cày kéo, trâu sinh sản hoặc nghé.',
    sources: [book('Khởi nghiệp với nghề chăn nuôi gia súc', 675)],
    stages: [
      {
        name: 'Làm quen thức ăn',
        tasks: [
          task(
            'feeding',
            [0, 1, 29],
            'Cho trâu ăn cỏ, tập ăn thức ăn tinh',
            'Cỏ, rơm ăn tự do; thức ăn tinh chia sáng và chiều, khoảng 1 kg mỗi con mỗi ngày ở tháng đầu. Nước sạch luôn có sẵn.',
            '06:30',
          ),
          task(
            'weighing',
            1,
            'Cân trâu đầu kỳ',
            'Cân hoặc đo vòng ngực để chia khẩu phần và so sánh về sau.',
          ),
          task('inject', 3, 'Tẩy giun sán', DEWORM_NOTE),
          task('check', [2, 2, 28], 'Tắm chải trâu, dọn chuồng', COW_NOTE),
          task(
            'check',
            5,
            'Hỏi thú y lịch vắc-xin cho trâu',
            'Hỏi về lở mồm long móng, tụ huyết trùng và viêm da nổi cục; ghi lại mũi đã tiêm.',
          ),
        ],
      },
      {
        name: 'Vỗ béo',
        tasks: [
          task(
            'feeding',
            [30, 1, 89],
            'Cho trâu ăn thức ăn tinh và cỏ',
            'Tăng thức ăn tinh dần lên khoảng 2 kg mỗi con mỗi ngày ở tháng cuối; bớt đi lại. Trâu bỏ ăn thì gọi thú y.',
            '06:30',
          ),
          task('check', [30, 2, 88], 'Tắm chải trâu, dọn chuồng', COW_NOTE),
          task('weighing', [31, 30, 61], 'Cân trâu', WEIGH_NOTE),
          task('harvest', 90, 'Xuất bán trâu', SELL_NOTE, '06:30'),
        ],
      },
    ],
  }),
  template({
    id: templateId(521),
    code: 'care.de-vo-beo.v1',
    name: 'Dê thịt vỗ béo',
    domain: 'LIVESTOCK',
    speciesIds: ['LIVESTOCK_GOAT'],
    speciesLabels: ['dê', 'dê thịt'],
    excludeLabels: ['sữa', 'sinh sản', 'giống', 'cái'],
    basis:
      'Lịch cho một đợt vỗ béo dê khoảng 2–3 tháng, tính từ ngày bắt đầu vỗ béo. Lịch này không dùng cho dê sữa, dê sinh sản hoặc dê con còn bú.',
    sources: [
      book('Làm giàu từ chăn nuôi', 296),
      book('Khởi nghiệp với nghề chăn nuôi gia súc', 675),
    ],
    stages: [
      {
        name: 'Làm quen thức ăn',
        tasks: [
          task(
            'feeding',
            [0, 1, 13],
            'Cho dê ăn cỏ lá, tập ăn thức ăn tinh',
            'Đổi thức ăn dần trong 4–5 ngày rồi mới tăng. Cỏ lá phải khô ráo, sạch; nước sạch luôn có sẵn.',
            '06:30',
          ),
          task('weighing', 1, 'Cân dê đầu kỳ', WEIGH_NOTE),
          task('check', [2, 2, 12], 'Quét dọn sàn chuồng, máng ăn', BARN_NOTE),
          task('inject', 3, 'Tẩy giun sán', DEWORM_NOTE),
          task(
            'check',
            5,
            'Hỏi thú y lịch vắc-xin, xem móng dê',
            'Dê tiêm phòng 2 lần mỗi năm, cách nhau 6 tháng; hỏi thú y dê đang thiếu mũi nào. Móng dài thì cắt gọt.',
          ),
        ],
      },
      {
        name: 'Vỗ béo',
        tasks: [
          task(
            'feeding',
            [14, 1, 74],
            'Cho dê ăn thức ăn tinh và cỏ lá',
            'Mỗi con khoảng 4–5 kg cỏ lá và 0,4–0,6 kg thức ăn tinh một ngày; cho vận động 3–4 giờ. Con chướng bụng, tiêu chảy thì tách riêng.',
            '06:30',
          ),
          task('check', [14, 2, 74], 'Quét dọn sàn chuồng, máng ăn', BARN_NOTE),
          task('weighing', [29, 28, 57], 'Cân dê', WEIGH_NOTE),
          task('harvest', 75, 'Xuất bán dê', SELL_NOTE, '06:30'),
        ],
      },
    ],
  }),
];
