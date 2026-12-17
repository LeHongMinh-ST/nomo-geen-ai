/**
 * Copy, routes and sample data for the community feed screen.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
import type {
	CommunityCategory,
	CommunityFilter,
	CommunityNewsItem,
	CommunityPost,
	CommunityTab,
} from './model';

export const communityRoutes = {
	home: '/home',
	expert: '/expert',
	community: '/community',
	profile: '/profile',
	voice: '/voice',
	notifications: '/notifications',
} as const;

export const communityCopy = {
	metaTitle: 'Cộng đồng — NomoGreen AI',
	metaDescription:
		'Bà con chia sẻ kinh nghiệm trồng trọt, chăn nuôi, thủy sản và cập nhật tin mới nhà nông.',
	headerTitle: 'Cộng đồng',
	headerSubtitle: 'Bà con chia sẻ kinh nghiệm, tin mới nhà nông',
	tabsLabel: 'Nội dung cộng đồng',
	composerLabel: 'Viết bài chia sẻ',
	composerPlaceholder: 'Cô muốn chia sẻ hay hỏi gì?',
	cameraLabel: 'Chụp ảnh chia sẻ',
	filtersLabel: 'Lọc bài viết theo lĩnh vực',
	composerSheetTitle: 'Chia sẻ với cộng đồng',
	composerSheetDescription: 'Viết điều cô muốn chia sẻ hoặc hỏi bà con.',
	postContentLabel: 'Nội dung bài chia sẻ',
	postContentPlaceholder: 'Cô muốn chia sẻ hay hỏi gì?',
	cancelLabel: 'Hủy',
	submitLabel: 'Đăng bài',
	expertReplyPrefix: 'Chuyên gia trả lời:',
	authorYou: 'Cô Lan',
	authorMeta: 'Đông Anh, Hà Nội · Vừa xong',
	authorInitial: 'L',
	authorTag: 'Kinh nghiệm',
	emptyFeedTitle: 'Chưa có bài viết',
	emptyFeedDescription: 'Chọn lĩnh vực khác hoặc chia sẻ kinh nghiệm đầu tiên của cô.',
	toasts: {
		emptyPost: 'Cô nhập nội dung trước khi đăng nhé.',
		posted: 'Đã đăng bài chia sẻ.',
		photoPending: 'Đăng ảnh sẽ sớm hoạt động.',
		cameraPending: 'Chụp ảnh chẩn đoán sẽ sớm hoạt động. Cô hỏi bằng giọng nói ngay được nhé.',
		historyEmpty: 'Chưa có lịch sử hỏi đáp.',
		newsPending: 'Bài viết đang được cập nhật.',
	},
} as const;

export const communityTabs: { value: CommunityTab; label: string }[] = [
	{ value: 'dien-dan', label: 'Diễn đàn' },
	{ value: 'tin-tuc', label: 'Tin tức' },
];

export const communityFilters: { value: CommunityFilter; label: string }[] = [
	{ value: 'all', label: 'Tất cả' },
	{ value: 'rau-mau', label: 'Rau màu' },
	{ value: 'chan-nuoi', label: 'Chăn nuôi' },
	{ value: 'thuy-san', label: 'Thủy sản' },
];

export const communityCategories: Record<CommunityCategory, string> = {
	'rau-mau': 'Rau màu',
	'chan-nuoi': 'Chăn nuôi',
	'thuy-san': 'Thủy sản',
};

export const communityPosts: CommunityPost[] = [
	{
		id: 'bau-cai-sau-to',
		author: 'Chú Hùng',
		initial: 'H',
		meta: 'Đông Anh, Hà Nội · 2 giờ trước',
		content:
			'Bắp cải nhà tôi bị sâu tơ nhiều. Bắt tay buổi sáng kết hợp bẫy dính vàng, một tuần thì đỡ hẳn, không phải phun thuốc.',
		category: 'rau-mau',
		tags: ['Rau màu', 'Sâu tơ'],
		imageLabel: 'Ảnh luống bắp cải',
		expertAnswer:
			'Cách làm đúng IPM. Nếu sâu nhiều có thể phun chế phẩm Bt, cách ly 5–7 ngày trước khi hái.',
	},
	{
		id: 'lon-con-tieu-chay',
		author: 'Chị Mai',
		initial: 'M',
		meta: 'Xuân Canh, Đông Anh · 4 giờ trước',
		content: 'Lợn con 10 ngày tuổi bị tiêu chảy vàng, nên bù nước thế nào để không mất sức ạ?',
		category: 'chan-nuoi',
		tags: ['Chăn nuôi', 'Tiêu chảy'],
		imageLabel: 'Ảnh chuồng lợn',
		expertAnswer:
			'Bù điện giải ORS theo hướng dẫn, giữ ấm chuồng và cho bú mẹ đều. Nếu phân lẫn máu, gọi bác sĩ thú y ngay.',
	},
	{
		id: 'ao-ca-duc',
		author: 'Anh Bình',
		initial: 'B',
		meta: 'Vĩnh Ngọc, Đông Anh · Hôm qua',
		content: 'Ao cá rô phi nước hơi đục, cá nổi đầu sáng sớm. Cần xử lý gì trước khi cho ăn lại?',
		category: 'thuy-san',
		tags: ['Thủy sản', 'Nước ao'],
		imageLabel: 'Ảnh mặt ao',
		expertAnswer:
			'Giảm cho ăn 1 bữa, tăng sục khí, thay 20% nước tầng đáy. Kiểm tra oxy hòa tan trước khi xử lý.',
	},
];

export const communityNews: CommunityNewsItem[] = [
	{
		id: 'cabbage-price',
		categoryLabel: 'Giá cả',
		timeLabel: '2 giờ trước',
		title: 'Giá bắp cải chợ Đông Anh tăng trước Tết',
		description: 'Bắp cải 12.000 đ/kg, tăng 2.000 đ so với tuần trước.',
		imageLabel: 'Ảnh chợ rau',
		imageClass: 'bg-[#DDEBD3]',
	},
	{
		id: 'cold-wave',
		categoryLabel: 'Thời tiết',
		timeLabel: 'Hôm nay',
		title: 'Rét đậm từ 18/12: giữ ấm rau và gà',
		description: 'Phủ bạt luống rau, che kín chuồng gà ban đêm.',
		imageLabel: 'Ảnh luống rau phủ bạt',
		imageClass: 'bg-[#DCEAF5]',
	},
	{
		id: 'cabbage-worm',
		categoryLabel: 'Kỹ thuật',
		timeLabel: 'Hôm qua',
		title: 'Phòng sâu tơ trên rau cải mùa đông',
		description: 'Ưu tiên bắt tay, bẫy dính vàng, chế phẩm Bt.',
		imageLabel: 'Ảnh lá cải bị sâu',
		imageClass: 'bg-[#EFE3D3]',
	},
];
