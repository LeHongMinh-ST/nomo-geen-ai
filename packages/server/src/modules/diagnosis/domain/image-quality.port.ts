import type { ImageQualityAssessment } from './diagnosis.js';

export const IMAGE_QUALITY_PORT = Symbol('IMAGE_QUALITY_PORT');

export interface ImageQualityPort {
  assess(
    assets: Array<{ mime: string; sizeBytes: number }>,
  ): ImageQualityAssessment;
}
