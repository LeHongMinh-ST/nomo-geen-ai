import type { DiagnosisResult, LabelProductData, PlantIdentification } from '#lib/features/camera';

function svgDataUri(svg: string): string {
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export const sampleLeafPreview = svgDataUri(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#4f7d43"/><ellipse cx="160" cy="104" rx="96" ry="56" fill="#7cc35a"/><path d="M72 108 C118 62 202 62 250 102" stroke="#3f8f3a" stroke-width="6" fill="none"/><circle cx="138" cy="100" r="9" fill="#5a3e2b"/><circle cx="188" cy="114" r="7" fill="#5a3e2b"/><circle cx="204" cy="88" r="5" fill="#5a3e2b"/></svg>',
);

export const sampleLabelPreview = svgDataUri(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#3f5c36"/><rect x="54" y="24" width="212" height="152" rx="14" fill="#ffffff"/><rect x="74" y="42" width="120" height="14" rx="4" fill="#1e8b3c"/><rect x="74" y="72" width="170" height="10" rx="4" fill="#10261a"/><rect x="74" y="92" width="146" height="10" rx="4" fill="#10261a"/><rect x="74" y="112" width="160" height="10" rx="4" fill="#10261a"/><rect x="74" y="140" width="94" height="18" rx="6" fill="#f5a623"/></svg>',
);

export const sampleDiagnosis: DiagnosisResult = {
	name: 'Sâu tơ',
	scientificName: 'Plutella xylostella',
	confidence: 86,
	severity: 'medium',
	spreadSpeed: 'Nhanh nếu trời khô hanh',
	symptoms: [
		'Lá bị ăn thủng thành lỗ nhỏ',
		'Có sâu nhỏ màu xanh ở mặt dưới lá',
		'Phân sâu màu nâu nhạt quanh vết ăn',
	],
	possibilities: [
		{ name: 'Đốm vòng', scientificName: 'Alternaria brassicae', confidence: 41 },
		{ name: 'Đốm lá', scientificName: 'Xanthomonas campestris', confidence: 18 },
	],
	measures: [
		{
			id: 'cultural',
			category: 'cultural',
			title: 'Ngắt bỏ lá bị sâu và vệ sinh luống',
			detail: 'Thu gom lá, cỏ dại ra khỏi vườn để hạn chế nơi trú của sâu.',
		},
		{
			id: 'biological',
			category: 'biological',
			title: 'Phun chế phẩm sinh học Bt theo nhãn sản phẩm',
			detail: 'Phun chiều mát, đọc kỹ liều và thời gian cách ly trên nhãn.',
		},
		{
			id: 'chemical',
			category: 'chemical',
			title: 'Chỉ dùng thuốc khi mật độ sâu vượt ngưỡng',
			detail: 'Chọn sản phẩm có nhãn đăng ký cho rau cải và hỏi cán bộ khuyến nông trước khi dùng.',
		},
	],
	imageUrl: sampleLeafPreview,
	imageAlt: 'Lá cải bị ăn thủng thành lỗ nhỏ',
};

export const sampleLowConfidenceDiagnosis: DiagnosisResult = {
	...sampleDiagnosis,
	confidence: 48,
	severity: 'high',
	lowConfidence: true,
};

export const samplePlant: PlantIdentification = {
	speciesName: 'Cải ngọt',
	scientificName: 'Brassica rapa',
	confidence: 92,
	estimatedStage: 'Cây con · 8–12 ngày sau trồng',
	careNeeds: {
		water: 'Tưới sáng sớm hoặc chiều mát, giữ đất ẩm vừa',
		light: 'Nắng 4–6 giờ mỗi ngày',
		fertilizer: 'Bón hữu cơ vi sinh sau 10 ngày',
	},
	regionWarning: 'Vụ Đông ở Đông Anh dễ mốc sương, nên che chắn khi đêm lạnh.',
	imageUrl: sampleLeafPreview,
	imageAlt: 'Cây cải ngọt non',
};

export const sampleLabel: LabelProductData = {
	productName: 'AbaGreen 3.6EC',
	productType: 'Thuốc trừ sâu',
	activeIngredient: 'Abamectin',
	concentration: '3.6% (36 g/lít)',
	toxicityClass: 'Nhóm độc II',
	targets: 'Sâu tơ, sâu xanh trên rau ăn lá',
	dosage: '10 ml/bình 16 lít',
	withdrawalPeriod: '7 ngày',
	animalWithdrawal: 'Không dùng cho gà đang đẻ',
	beeFishToxicity: 'Độc với ong và cá',
	protection: 'Khẩu trang, găng tay, kính, áo dài tay',
	expiryDate: '12/2027',
	compatibleCrops: 'Cải ngọt, cải xanh',
	incompatibleCrops: 'Không dùng cho cây đang ra hoa',
	plainExplanation:
		'Pha 1 nắp chai (10 ml) cho 1 bình 16 lít, phun sáng sớm hoặc chiều mát. Sau khi phun phải chờ đủ 7 ngày mới hái rau cho cả nhà ăn.',
	ocrConfidence: 98,
	legible: true,
	catalogMatched: true,
};

export const sampleLabelRestricted: LabelProductData = {
	...sampleLabel,
	ocrConfidence: 32,
	legible: false,
	catalogMatched: false,
};
