/**
 * Copy, routes and labels for the real photo diagnosis flow.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const diagnosisRoutes = {
	home: '/home',
	diagnosis: '/diagnosis',
} as const;

export const diagnosisTabs = [
	{ value: 'capture', label: 'Chẩn đoán' },
	{ value: 'history', label: 'Lịch sử' },
] as const;

export type DiagnosisSubjectDomain = 'CROP' | 'LIVESTOCK' | 'AQUA';

export const diagnosisDomainOptions: Array<{
	value: DiagnosisSubjectDomain;
	label: string;
}> = [
	{ value: 'CROP', label: 'Trồng trọt' },
	{ value: 'LIVESTOCK', label: 'Chăn nuôi' },
	{ value: 'AQUA', label: 'Thủy sản' },
];

export const diagnosisDomainCopy: Record<
	DiagnosisSubjectDomain,
	{
		cameraTitle: string;
		cameraHint: string;
		previewAlt: string;
		retakeDefault: string;
		retakeButton: string;
	}
> = {
	CROP: {
		cameraTitle: 'Chụp ảnh cây trồng',
		cameraHint:
			'Đặt lá, thân hoặc quả bị bệnh vào khung rồi bấm chụp. Bạn cũng có thể chọn ảnh có sẵn.',
		previewAlt: 'Ảnh cây vừa chụp để chẩn đoán',
		retakeDefault:
			'Ảnh chưa đủ rõ hoặc chưa đủ tin cậy. Hãy chụp lại gần cây hơn, đủ sáng và giữ chắc tay.',
		retakeButton: 'Chụp lại ảnh',
	},
	LIVESTOCK: {
		cameraTitle: 'Chụp ảnh vật nuôi',
		cameraHint:
			'Đặt vùng da, lông hoặc con vật cần kiểm tra vào khung rồi bấm chụp. Bạn cũng có thể chọn ảnh có sẵn.',
		previewAlt: 'Ảnh vật nuôi vừa chụp để chẩn đoán',
		retakeDefault:
			'Ảnh chưa đủ rõ hoặc chưa đủ tin cậy. Hãy chụp lại gần vùng bất thường, đủ sáng và giữ chắc tay.',
		retakeButton: 'Chụp lại ảnh',
	},
	AQUA: {
		cameraTitle: 'Chụp ảnh thủy sản',
		cameraHint:
			'Đặt cá, tôm hoặc vùng bất thường trên cơ thể vào khung rồi bấm chụp. Bạn cũng có thể chọn ảnh có sẵn.',
		previewAlt: 'Ảnh thủy sản vừa chụp để chẩn đoán',
		retakeDefault:
			'Ảnh chưa đủ rõ hoặc chưa đủ tin cậy. Hãy chụp lại gần cá/tôm hơn, đủ sáng và giữ chắc tay.',
		retakeButton: 'Chụp lại ảnh',
	},
};

export const diagnosisCopy = {
	metaTitle: 'Chẩn đoán ảnh — NomoGreen AI',
	metaDescription:
		'Chụp ảnh cây trồng để nhận gợi ý chẩn đoán từ AI, xem nguồn, độ tin cậy và khuyến cáo an toàn.',
	headerTitle: 'Chẩn đoán ảnh',
	backLabel: 'Quay lại',
	tabsLabel: 'Chọn màn chẩn đoán',
	camera: {
		title: 'Chụp ảnh cây trồng',
		hint: 'Đặt lá, thân hoặc quả bị bệnh vào khung rồi bấm chụp. Bạn cũng có thể chọn ảnh có sẵn.',
		unavailable: 'Thiết bị chưa hỗ trợ camera. Bạn có thể chọn ảnh có sẵn trong thư viện.',
		denied: 'Chưa được cấp quyền camera. Bạn bật quyền camera hoặc chọn ảnh từ thư viện.',
		captureFailed: 'Chưa chụp được ảnh. Bạn thử lại hoặc chọn ảnh từ thư viện.',
		previewAlt: 'Ảnh cây vừa chụp để chẩn đoán',
		photoFilename: 'diagnosis-photo.jpg',
	},
	processing: {
		uploading: 'Đang tải ảnh lên máy chủ…',
		creating: 'Đang tạo ca chẩn đoán…',
		analyzing: 'Đang phân tích ảnh trên máy chủ. Bạn chờ trong giây lát…',
		loadingCase: 'Đang tải kết quả chẩn đoán…',
	},
	uploadError: {
		title: 'Chưa gửi được ảnh chẩn đoán',
		retry: 'Thử lại',
		otherPhoto: 'Chọn ảnh khác',
	},
	offline: {
		photoLabel: 'Ảnh chẩn đoán chờ gửi',
		waiting: 'Chưa gửi ảnh — đang chờ mạng',
		detail: 'Ảnh sẽ được tải lên và phân tích khi có mạng. Bạn không cần chụp lại.',
		queueTitle: 'Ảnh đang chờ mạng',
		empty: 'Không có ảnh nào đang chờ đồng bộ.',
		otherPhoto: 'Chọn ảnh khác',
		pending: 'Chờ mạng',
		failed: 'Lỗi đồng bộ',
		discard: 'Hủy',
	},
	caseError: {
		title: 'Không tải được kết quả chẩn đoán',
		retry: 'Thử lại',
	},
	result: {
		sourceTitle: 'Nguồn kết quả',
		candidateSource: 'Nguồn',
		versionsTitle: 'Phiên bản xử lý',
		versionsEmpty: 'Chưa có thông tin phiên bản.',
		disclaimerTitle: 'Lưu ý an toàn',
		newPhoto: 'Chụp ảnh mới',
		chooseCandidateTitle: 'Chọn kết quả đúng',
		chooseCandidateHint: 'Chọn ứng viên phù hợp nhất để lưu vào hồ sơ.',
		selectedCandidate: 'Đã chọn',
		viewInFarm: 'Xem trong Hồ sơ sản xuất',
		unitLabel: 'Gắn với đơn vị sản xuất (tuỳ chọn)',
		unitPlaceholder: 'Không gắn đơn vị',
	},
	retake: {
		title: 'Cần chụp lại ảnh',
		qualityLabel: 'Ảnh chưa đạt yêu cầu',
		guidanceDefault:
			'Ảnh chưa đủ rõ hoặc chưa đủ tin cậy. Hãy chụp lại gần cây hơn, đủ sáng và giữ chắc tay.',
		retakeButton: 'Chụp lại ảnh',
		flags: {
			TOO_SMALL: 'Ảnh quá nhỏ hoặc mờ',
			NO_IMAGE: 'Chưa có ảnh hợp lệ',
		},
	},
	failed: {
		title: 'Chưa phân tích được ảnh',
		defaultDetail: 'Hệ thống chưa có kết quả cho ca này. Bạn thử chụp lại ảnh mới nhé.',
		newPhoto: 'Chụp ảnh mới',
	},
	feedback: {
		title: 'Kết quả này có đúng với cây của bạn không?',
		description: 'Phản hồi giúp NomoGreen cải thiện chẩn đoán cho các vụ sau.',
		helpful: 'Hữu ích',
		notHelpful: 'Chưa hữu ích',
		actualResultLabel: 'Tên bệnh/sâu thực tế (nếu biết)',
		actualResultPlaceholder: 'Ví dụ: Sâu tơ',
		noteLabel: 'Ghi chú thêm',
		notePlaceholder: 'Ví dụ: Cây cải ngọt bị ăn thủng lá nhiều',
		submit: 'Gửi phản hồi',
		submitting: 'Đang gửi…',
		successTitle: 'Đã gửi phản hồi',
		successDetail: 'Cảm ơn bạn đã giúp NomoGreen cải thiện chẩn đoán.',
		errorTitle: 'Chưa gửi được phản hồi',
		ratingRequired: 'Bạn chọn “Hữu ích” hoặc “Chưa hữu ích” trước khi gửi.',
	},
	history: {
		loading: 'Đang tải lịch sử chẩn đoán…',
		errorTitle: 'Không tải được lịch sử chẩn đoán',
		emptyTitle: 'Chưa có lượt chẩn đoán nào',
		emptyDescription: 'Ảnh cây bạn chụp và kết quả chẩn đoán sẽ được lưu tại đây.',
		retry: 'Thử lại',
		openLabel: 'Mở kết quả chẩn đoán',
		status: {
			COMPLETED: 'Đã có kết quả',
			NEEDS_RETAKE: 'Cần chụp lại',
			ANALYZING: 'Đang phân tích',
			QUALITY_CHECK: 'Đang kiểm tra ảnh',
			DRAFT: 'Đang xử lý',
			FAILED: 'Chưa phân tích được',
			default: 'Đang xử lý',
		},
		summary: {
			analyzing: 'AI đang phân tích ảnh.',
			failed: 'Chưa có kết quả cho ca này.',
			retake: 'Ảnh chưa đạt yêu cầu, cần chụp lại.',
		},
	},
} as const;

export const diagnosisErrorMessages: Record<string, string> = {
	VISION_PROVIDER_UNAVAILABLE: 'Dịch vụ AI chưa sẵn sàng. Bạn thử lại sau hoặc chụp ảnh mới nhé.',
	AI_PROVIDER_UNAVAILABLE: 'Dịch vụ AI chưa sẵn sàng. Bạn thử lại sau hoặc chụp ảnh mới nhé.',
	AI_PROVIDER_FAILED: 'Dịch vụ AI đang lỗi. Bạn thử lại sau hoặc chụp ảnh mới nhé.',
	AI_TIMEOUT: 'Dịch vụ AI phản hồi quá lâu. Bạn thử lại sau nhé.',
	DIAGNOSIS_ANALYSIS_FAILED: 'Chưa phân tích được ảnh. Bạn thử lại sau nhé.',
};
