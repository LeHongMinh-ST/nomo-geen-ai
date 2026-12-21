export type CameraMode = 'diagnosis' | 'label';

export type CameraPermission = 'idle' | 'requesting' | 'ready' | 'denied' | 'error';

export type DiagnosisGuidePart =
	'leaf' | 'stem' | 'fruit' | 'body' | 'skin' | 'lesion' | 'whole' | 'gills';

export type DiagnosisPlantPart = DiagnosisGuidePart;

export interface DiagnosisGuidePartOption {
	id: DiagnosisGuidePart;
	label: string;
}

export type ImageQualityIssue = 'blurry' | 'dark' | 'far';

export type DiagnosisSeverity = 'low' | 'medium' | 'high';

export type IpmCategory = 'cultural' | 'biological' | 'chemical';

export interface DiagnosisPossibility {
	id?: string;
	name: string;
	scientificName?: string;
	/** Confidence percentage (0–100). */
	confidence: number;
	note?: string;
}

export interface IpmMeasure {
	id?: string;
	category: IpmCategory;
	title: string;
	detail?: string;
	/** Rendered only when provided by the parent; never inferred by the component. */
	productName?: string;
	activeIngredient?: string;
	dosage?: string;
}

export interface DiagnosisResult {
	name: string;
	scientificName?: string;
	/** Confidence percentage (0–100). */
	confidence: number;
	severity: DiagnosisSeverity;
	spreadSpeed?: string;
	symptoms: string[];
	measures: IpmMeasure[];
	possibilities?: DiagnosisPossibility[];
	imageUrl?: string;
	imageAlt?: string;
	lowConfidence?: boolean;
	disclaimer?: string;
}

export interface PlantCareNeeds {
	water?: string;
	light?: string;
	fertilizer?: string;
}

export interface PlantIdentification {
	speciesName: string;
	scientificName?: string;
	/** Confidence percentage (0–100). */
	confidence?: number;
	estimatedStage?: string;
	careNeeds?: PlantCareNeeds;
	regionWarning?: string;
	imageUrl?: string;
	imageAlt?: string;
	disclaimer?: string;
}

export interface LabelProductData {
	productName: string;
	productType?: string;
	activeIngredient?: string;
	concentration?: string;
	toxicityClass?: string;
	targets?: string;
	dosage?: string;
	withdrawalPeriod?: string;
	animalWithdrawal?: string;
	beeFishToxicity?: string;
	protection?: string;
	expiryDate?: string;
	compatibleCrops?: string;
	incompatibleCrops?: string;
	plainExplanation?: string;
	/** OCR confidence percentage (0–100). */
	ocrConfidence?: number;
	legible?: boolean;
	catalogMatched?: boolean;
	disclaimer?: string;
}

export type UnknownProductVariant = 'unclear' | 'no-catalog' | 'low-confidence';
