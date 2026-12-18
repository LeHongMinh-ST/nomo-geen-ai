/** Copy for the shared offline read-cache banner. */
export const offlineDataBannerCopy = {
	title: 'Dữ liệu đã lưu',
	description: (label: string, timeLabel: string) =>
		`${label} đang hiển thị dữ liệu đã lưu lúc ${timeLabel}, không phải dữ liệu mới. Kết nối lại để cập nhật.`,
} as const;
