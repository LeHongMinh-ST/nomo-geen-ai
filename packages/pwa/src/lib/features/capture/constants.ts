/**
 * Vietnamese copy for the 0-text capture feature components.
 * UI copy stays here; identifiers and comments stay English.
 */
export const captureCopy = {
	fallback: {
		other: 'Khác',
		later: 'Để sau',
		unknown: 'Không biết',
	},
	status: {
		processing: {
			tone: 'info',
			message: 'Đang xử lý bản ghi…',
			detail: 'Em đang chuyển lời và phân tích câu nói.',
		},
		unclear: {
			tone: 'warn',
			message: 'Em chưa nghe rõ',
			detail: 'Bạn thử nói lại ngắn hơn hoặc chọn chip/gõ tay giúp em.',
		},
		offline: {
			tone: 'warn',
			message: 'Chưa lưu — đang chờ mạng',
			detail: 'Bản ghi sẽ được chuyển lời khi có mạng và chưa được lưu cho tới khi bạn xác nhận.',
		},
		transcribed: {
			tone: 'info',
			message: 'Đã chuyển lời',
			detail: 'Mời bạn xem lại nội dung và xác nhận trước khi lưu.',
		},
		saved: {
			tone: 'safe',
			message: 'Đã lưu',
			detail: 'Bản ghi đã được lưu sau khi bạn xác nhận.',
		},
		failed: {
			tone: 'danger',
			message: 'Chưa thể lưu',
			detail: 'Kiểm tra kết nối rồi thử lại giúp em.',
		},
	},
	actions: {
		retry: 'Thử lại',
		cancel: 'Hủy',
		viewSchedule: 'Xem lịch chăm sóc',
		undo: 'Hoàn tác',
	},
	queueStatus: {
		pending: 'Chờ mạng',
		transcribing: 'Đang xử lý',
		syncing: 'Đang đồng bộ',
		transcribed: 'Đã chuyển lời',
		saved: 'Đã lưu',
		failed: 'Lỗi đồng bộ',
	},
	draft: {
		missingTitle: 'Còn thiếu thông tin bắt buộc',
		unverifiedTitle: 'Loài chưa được xác minh',
		staleTitle: 'Bản nháp đã thay đổi ở nơi khác',
		staleDetail: 'Bản nháp mới hơn đã có trên máy chủ. Bạn xem lại bản mới nhất trước khi lưu.',
		reload: 'Xem bản mới nhất',
		voiceEdit: 'Nói để sửa',
		dependentReset: 'Đã bỏ gợi ý cũ cho các mục phụ thuộc.',
		readAloud: 'Nghe đọc',
		readAloudStop: 'Dừng đọc',
		readAloudAria: 'Nghe đọc thẻ xác nhận',
		readAloudStopAria: 'Dừng đọc thẻ xác nhận',
	},
	editor: {
		title: 'Sửa thông tin',
		species: 'Loài cây',
		siteName: 'Tên khu vực',
		activity: 'Hoạt động',
		note: 'Ghi chú',
		careOptions: [
			{ value: 'watering', label: 'Tưới nước' },
			{ value: 'weeding', label: 'Làm cỏ' },
			{ value: 'pruning', label: 'Tỉa cành/lá' },
			{ value: 'manual_pest_removal', label: 'Bắt sâu thủ công' },
			{ value: 'observation', label: 'Quan sát' },
		],
	},
} as const;
