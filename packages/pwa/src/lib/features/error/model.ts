export type ErrorKind = 'request' | 'missing' | 'server';

/** Screen for an HTTP status: 404, any other 4xx, and everything else as a server fault. */
export function errorKind(status: number): ErrorKind {
	if (status === 404) return 'missing';
	return status >= 400 && status < 500 ? 'request' : 'server';
}

export const errorCopy: Record<ErrorKind, { title: string; message: string }> = {
	request: {
		title: 'Thông tin gửi lên chưa đúng',
		message: 'Có thể ảnh bị lỗi hoặc còn thiếu thông tin. Bạn xem lại rồi gửi lần nữa nhé.',
	},
	missing: {
		title: 'Không tìm thấy trang này',
		message: 'Trang có thể đã được dời đi hoặc không còn nữa.',
	},
	server: {
		title: 'NomoGreen đang gặp trục trặc',
		message: 'Lỗi ở phía chúng tôi, không phải do bạn. Bạn chờ một lát rồi thử lại nhé.',
	},
};
