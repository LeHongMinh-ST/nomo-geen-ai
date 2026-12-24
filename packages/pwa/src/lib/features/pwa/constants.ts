export const pwaComponentsCopy = {
	offlineQueue: {
		careComplete: (title: string) => `Hoàn thành: ${title}`,
		careSkip: (title: string) => `Bỏ qua: ${title}`,
		careReschedule: (title: string, date: string, time: string) =>
			`Dời lịch: ${title} → ${date}${time ? ` ${time}` : ''}`,
		confirm: 'Xác nhận bản nháp',
		voice: 'Bản ghi âm chờ nhận diện giọng nói',
		photo: 'Ảnh chẩn đoán',
		turn: (text: string) => (text ? `Lời nhập: ${text}` : 'Lượt nhập chờ gửi'),
		other: 'Mục chờ đồng bộ',
		createdAt: (label: string) => `Lưu lúc ${label}`,
		skipReason: (reason: string) => `Lý do: ${reason}`,
	},
	offline: {
		offlineTitle: 'Đang offline',
		offlineDescription: (count: number) =>
			count > 0
				? `${count} thao tác đang chờ mạng để đồng bộ. Dữ liệu đã xem vẫn mở bình thường.`
				: 'Dữ liệu đã xem vẫn mở bình thường; mục mới sẽ chờ đồng bộ khi có mạng.',
		onlinePendingTitle: 'Đang đồng bộ dữ liệu',
		onlinePendingDescription: (count: number) => `${count} thao tác chờ đồng bộ lên máy chủ.`,
		syncing: 'Đang đồng bộ…',
		retry: 'Thử lại',
		openQueue: 'Xem hàng đợi',
		lastSynced: (label: string) => `Đồng bộ lần cuối: ${label}`,
	},
	syncQueue: {
		title: 'Hàng đợi đồng bộ',
		description: 'Mục chờ mạng hoặc lỗi sẽ được gửi lại khi có kết nối.',
		offline: 'Đang offline — mục trong hàng đợi sẽ tự đồng bộ khi có mạng.',
		syncing: 'Đang đồng bộ hàng đợi…',
		syncAll: 'Đồng bộ tất cả',
		syncOne: 'Thử lại',
		discard: 'Bỏ mục',
		emptyTitle: 'Hàng đợi trống',
		emptyDescription: 'Không có mục nào chờ đồng bộ. Mọi thay đổi đã lên máy chủ.',
		loading: 'Đang tải hàng đợi…',
		errorTitle: 'Chưa đồng bộ được',
		statuses: {
			pending: 'Chờ mạng',
			syncing: 'Đang gửi',
			failed: 'Lỗi đồng bộ',
			synced: 'Đã đồng bộ',
		},
	},
	install: {
		title: 'Cài NomoGreen vào máy',
		description: 'Mở nhanh ngoài ruộng, vẫn dùng khi mạng yếu và nhận nhắc đúng giờ.',
		install: 'Cài ứng dụng',
		installing: 'Đang mở hộp thoại cài đặt…',
		iosHint: 'Xem cách cài trên iPhone',
		howTo: 'Xem cách cài',
		installed: 'NomoGreen đã được cài trên thiết bị này.',
		standaloneNote: 'Bạn đang dùng NomoGreen ở chế độ ứng dụng đã cài.',
		dismiss: 'Để sau',
		sheetTitle: 'Cài NomoGreen vào màn hình chính',
		iosSteps: [
			'Nhấn nút Chia sẻ ở thanh trình duyệt Safari.',
			'Chọn “Thêm vào Màn hình chính”.',
			'Nhấn “Thêm” để hoàn tất.',
		],
		androidSteps: [
			'Nhấn nút Cài ứng dụng bên dưới nếu trình duyệt hỗ trợ.',
			'Hoặc mở menu trình duyệt và chọn “Cài ứng dụng” / “Thêm vào Màn hình chính”.',
		],
		done: 'Đóng',
		unavailable: 'Trình duyệt này chưa hỗ trợ cài trực tiếp; hãy làm theo hướng dẫn thủ công.',
	},
	update: {
		title: 'Đã có phiên bản mới',
		description: (version: string) =>
			version
				? `Phiên bản ${version} đã sẵn sàng. Cập nhật để dùng các sửa lỗi mới nhất.`
				: 'Bản mới đã sẵn sàng để tải.',
		update: 'Cập nhật ngay',
		updating: 'Đang cập nhật…',
		later: 'Để sau',
		dismissLabel: 'Đóng thông báo cập nhật',
	},
	context: {
		label: (name: string) => `Đang tư vấn cho: ${name}`,
		detailDefault: 'Câu trả lời và gợi ý sẽ dùng ngữ cảnh đang chọn.',
		change: 'Đổi ngữ cảnh',
		dismissLabel: 'Đóng ngữ cảnh',
	},
} as const;
