import type { DiagnosisGuidePartOption } from '#lib/features/camera';

/**
 * Copy, routes and labels for the real photo diagnosis flow.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const diagnosisRoutes = {
	home: '/home',
	diagnosis: '/capture',
	farm: '/farm',
} as const;

export const diagnosisTabs = [
	{ value: 'capture', label: 'Chẩn đoán' },
	{ value: 'history', label: 'Lịch sử' },
] as const;

export type DiagnosisField = 'crop' | 'livestock' | 'aquaculture';

/** Field context from `?field=` or the selected unit domain; defaults to crop copy. */
export const diagnosisFieldCopy: Record<
	DiagnosisField,
	{
		label: string;
		subject: string;
		metaTitle: string;
		metaDescription: string;
		cameraTitle: string;
		cameraHint: string;
		previewAlt: string;
		guideParts: readonly DiagnosisGuidePartOption[];
	}
> = {
	crop: {
		label: 'Trồng trọt',
		subject: 'cây trồng',
		metaTitle: 'Chẩn đoán ảnh — NomoGreen AI',
		metaDescription:
			'Chụp ảnh cây trồng để nhận gợi ý chẩn đoán từ AI, xem nguồn, độ tin cậy và khuyến cáo an toàn.',
		cameraTitle: 'Chụp ảnh cây trồng',
		cameraHint:
			'Đặt lá, thân hoặc quả bị bệnh vào khung rồi bấm chụp. Bạn cũng có thể chọn ảnh có sẵn.',
		previewAlt: 'Ảnh cây vừa chụp để chẩn đoán',
		guideParts: [
			{ id: 'leaf', label: 'Lá' },
			{ id: 'stem', label: 'Thân' },
			{ id: 'fruit', label: 'Quả' },
		],
	},
	livestock: {
		label: 'Chăn nuôi',
		subject: 'vật nuôi',
		metaTitle: 'Chẩn đoán ảnh vật nuôi — NomoGreen AI',
		metaDescription:
			'Chụp ảnh vật nuôi để nhận gợi ý chẩn đoán từ AI, xem nguồn, độ tin cậy và khuyến cáo an toàn.',
		cameraTitle: 'Chụp ảnh vật nuôi',
		cameraHint: 'Chụp toàn thân con vật hoặc vùng da, lông khác thường, đủ sáng và giữ chắc tay.',
		previewAlt: 'Ảnh vật nuôi vừa chụp để chẩn đoán',
		guideParts: [
			{ id: 'body', label: 'Toàn thân' },
			{ id: 'skin', label: 'Da/lông' },
			{ id: 'lesion', label: 'Vùng bất thường' },
		],
	},
	aquaculture: {
		label: 'Thuỷ sản',
		subject: 'thuỷ sản',
		metaTitle: 'Chẩn đoán ảnh thuỷ sản — NomoGreen AI',
		metaDescription:
			'Chụp ảnh con giống thuỷ sản để nhận gợi ý chẩn đoán từ AI, xem nguồn, độ tin cậy và khuyến cáo an toàn.',
		cameraTitle: 'Chụp ảnh thuỷ sản',
		cameraHint: 'Chụp rõ con cá, tôm hoặc vùng bất thường, tránh loá mặt nước và giữ chắc tay.',
		previewAlt: 'Ảnh thuỷ sản vừa chụp để chẩn đoán',
		guideParts: [
			{ id: 'whole', label: 'Toàn con' },
			{ id: 'gills', label: 'Đầu/mang' },
			{ id: 'lesion', label: 'Vùng bất thường' },
		],
	},
};

export const diagnosisCopy = {
	metaTitle: 'Chẩn đoán ảnh — NomoGreen AI',
	metaDescription:
		'Chụp ảnh cây trồng để nhận gợi ý chẩn đoán từ AI, xem nguồn, độ tin cậy và khuyến cáo an toàn.',
	headerTitle: 'Chẩn đoán ảnh',
	backLabel: 'Quay lại',
	tabsLabel: 'Chọn màn chẩn đoán',
	context: {
		title: 'Ngữ cảnh (không bắt buộc)',
		unitLabel: 'Đơn vị sản xuất',
		unitPlaceholder: 'Không gắn đơn vị',
		unitNone: 'Không gắn đơn vị',
		unitHint: 'Chọn đơn vị để kết quả xuất hiện trong Sức khỏe hồ sơ sản xuất.',
		speciesLabel: 'Loài',
		speciesPlaceholder: 'Tự nhận diện từ ảnh',
		speciesNone: 'Tự nhận diện từ ảnh',
		speciesHint: 'Bỏ trống để hệ thống tự nhận diện từ ảnh hoặc ngữ cảnh hộ.',
		loading: 'Đang tải đơn vị sản xuất…',
		loadError: 'Chưa tải được danh sách đơn vị. Bạn vẫn có thể chẩn đoán ảnh ngay.',
		optionalHint: 'Có thể chẩn đoán không gắn đơn vị; ca sẽ chưa xuất hiện trong sức khỏe đơn vị.',
	},
	camera: {
		title: 'Chụp ảnh cây trồng',
		hint: 'Đặt lá, thân hoặc quả bị bệnh vào khung rồi bấm chụp. Bạn cũng có thể chọn ảnh có sẵn.',
		unavailable: 'Thiết bị chưa hỗ trợ camera. Bạn có thể chọn ảnh có sẵn trong thư viện.',
		denied:
			'Chưa được cấp quyền camera. Bạn bật quyền camera trong trình duyệt hoặc chọn ảnh từ thư viện.',
		captureFailed: 'Chưa chụp được ảnh. Bạn thử lại hoặc chọn ảnh từ thư viện.',
		previewAlt: 'Ảnh cây vừa chụp để chẩn đoán',
		photoFilename: 'diagnosis-photo.jpg',
	},
	processing: {
		uploading: 'Đang tải ảnh lên máy chủ…',
		creating: 'Đang tạo ca chẩn đoán…',
		analyzing: 'Đang phân tích ảnh trên máy chủ. Bạn chờ trong giây lát…',
		loadingCase: 'Đang tải kết quả chẩn đoán…',
		statuses: {
			QUEUED: 'Ảnh đang chờ máy chủ phân tích…',
			DRAFT: 'Đang chuẩn bị phân tích ảnh…',
			QUALITY_CHECK: 'Đang kiểm tra chất lượng ảnh…',
			ANALYZING: 'Đang phân tích ảnh trên máy chủ. Bạn chờ trong giây lát…',
		},
	},
	uploadError: {
		title: 'Chưa gửi được ảnh chẩn đoán',
		retry: 'Thử lại',
		otherPhoto: 'Chọn ảnh khác',
		tooLarge: 'Ảnh vượt quá dung lượng 5MB. Bạn chọn ảnh nhỏ hơn hoặc chụp lại nhé.',
		invalidType: 'Ảnh phải là JPEG, PNG hoặc WebP hợp lệ.',
		mimeMismatch: 'Định dạng ảnh không khớp nội dung tệp. Bạn chọn ảnh khác nhé.',
		empty: 'Ảnh đang rỗng. Bạn chọn ảnh khác nhé.',
		unreadable: 'Chưa đọc được ảnh. Bạn chọn ảnh khác nhé.',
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
	completedEmpty: {
		title: 'Chưa có ứng viên chẩn đoán',
		description:
			'Hệ thống đã phân tích xong nhưng chưa đối chiếu được ứng viên nào. Bạn có thể chụp lại ảnh rõ hơn.',
	},
	result: {
		sourceTitle: 'Nguồn kết quả',
		candidateSource: 'Nguồn',
		versionsTitle: 'Phiên bản xử lý',
		versionsEmpty: 'Chưa có thông tin phiên bản.',
		disclaimerTitle: 'Lưu ý an toàn',
		newPhoto: 'Chụp ảnh mới',
		selectCandidate: 'Chọn kết quả này',
		selectedCandidate: 'Đang chọn kết quả này',
		selectingCandidate: 'Đang lưu lựa chọn…',
		selectCandidateErrorTitle: 'Chưa lưu được lựa chọn ứng viên',
		farmCta: 'Xem trong Hồ sơ sản xuất',
		farmCtaHint: 'Kết quả đã lưu sẽ hiện trong khối Sức khỏe của hồ sơ vườn.',
	},
	retake: {
		title: 'Cần chụp lại ảnh',
		guidanceDefault: 'Ảnh chưa đủ rõ. Hãy chụp lại gần hơn, đủ sáng và giữ chắc tay.',
		retakeButton: 'Chụp lại ảnh',
		otherPhotoButton: 'Chụp ảnh khác',
		unknown: {
			title: 'Chưa nhận diện được ảnh',
			status: 'Chưa nhận diện được',
			guidance:
				'NomoGreen chỉ nhận diện bệnh trên cây trồng, vật nuôi. Ảnh này có thể nằm ngoài phạm vi đó hoặc chưa đủ rõ.',
		},
		issues: {
			NOT_SUBJECT: {
				title: 'Ảnh ngoài phạm vi nhận diện',
				status: 'Không có cây, con vật',
			},
			OUT_OF_CATALOG: {
				title: 'Chưa khớp bệnh nào đã duyệt',
				status: 'Ngoài danh mục',
			},
		},
		observation: {
			title: 'Nhận xét sơ bộ của AI',
			badge: 'Tham khảo, chưa được chuyên gia duyệt',
			causes: 'Nguyên nhân có thể:',
		},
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
		title: 'Kết quả này có đúng với thực tế không?',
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
		emptyDescription: 'Ảnh bạn chụp và kết quả chẩn đoán sẽ được lưu tại đây.',
		retry: 'Thử lại',
		openLabel: 'Mở kết quả chẩn đoán',
		status: {
			QUEUED: 'Đang chờ phân tích',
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
			completedEmpty: 'Đã phân tích xong nhưng chưa có ứng viên phù hợp.',
		},
	},
} as const;

export type DiagnosisSubjectDomain = 'CROP' | 'LIVESTOCK' | 'AQUA';

const DOMAIN_FIELDS: Record<DiagnosisSubjectDomain, DiagnosisField> = {
	CROP: 'crop',
	LIVESTOCK: 'livestock',
	AQUA: 'aquaculture',
};

export const diagnosisDomainOptions: Array<{
	value: DiagnosisSubjectDomain;
	label: string;
}> = [
	{ value: 'CROP', label: diagnosisFieldCopy.crop.label },
	{ value: 'LIVESTOCK', label: diagnosisFieldCopy.livestock.label },
	{ value: 'AQUA', label: diagnosisFieldCopy.aquaculture.label },
];

export function diagnosisDomainForField(field: DiagnosisField): DiagnosisSubjectDomain {
	if (field === 'livestock') return 'LIVESTOCK';
	if (field === 'aquaculture') return 'AQUA';
	return 'CROP';
}

export function diagnosisFieldForDomain(domain: string | null | undefined): DiagnosisField | null {
	const normalized = (domain ?? '').trim().toUpperCase() as DiagnosisSubjectDomain;
	return DOMAIN_FIELDS[normalized] ?? null;
}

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
		...diagnosisFieldCopy.crop,
		retakeDefault: diagnosisCopy.retake.guidanceDefault,
		retakeButton: diagnosisCopy.retake.retakeButton,
	},
	LIVESTOCK: {
		...diagnosisFieldCopy.livestock,
		retakeDefault: diagnosisCopy.retake.guidanceDefault,
		retakeButton: diagnosisCopy.retake.retakeButton,
	},
	AQUA: {
		...diagnosisFieldCopy.aquaculture,
		retakeDefault: diagnosisCopy.retake.guidanceDefault,
		retakeButton: diagnosisCopy.retake.retakeButton,
	},
};

export const diagnosisErrorMessages: Record<string, string> = {
	VISION_PROVIDER_UNAVAILABLE: 'Dịch vụ AI chưa sẵn sàng. Bạn thử lại sau hoặc chụp ảnh mới nhé.',
	AI_PROVIDER_UNAVAILABLE: 'Dịch vụ AI chưa sẵn sàng. Bạn thử lại sau hoặc chụp ảnh mới nhé.',
	AI_PROVIDER_FAILED: 'Dịch vụ AI đang lỗi. Bạn thử lại sau hoặc chụp ảnh mới nhé.',
	AI_TIMEOUT: 'Dịch vụ AI phản hồi quá lâu. Bạn thử lại sau nhé.',
	DIAGNOSIS_ANALYSIS_FAILED: 'Chưa phân tích được ảnh. Bạn thử lại sau nhé.',
};
