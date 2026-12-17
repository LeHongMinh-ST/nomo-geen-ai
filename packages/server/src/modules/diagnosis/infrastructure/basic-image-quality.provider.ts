import { Injectable } from '@nestjs/common';
import {
  assessImageQuality,
  type ImageQualityAssessment,
} from '../domain/diagnosis.js';
import type { ImageQualityPort } from '../domain/image-quality.port.js';

@Injectable()
export class BasicImageQualityProvider implements ImageQualityPort {
  assess(
    assets: Array<{ mime: string; sizeBytes: number }>,
  ): ImageQualityAssessment {
    return assessImageQuality(assets);
  }
}
