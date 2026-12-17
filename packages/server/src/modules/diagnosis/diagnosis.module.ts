import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { MediaAssetsModule } from '../media-assets/media-assets.module.js';
import { DiagnosisController } from './api/diagnosis.controller.js';
import { DiagnosisService } from './application/diagnosis.service.js';
import { DiagnosisAnalysisHandler } from './application/diagnosis-analysis.handler.js';
import { DIAGNOSIS_REPOSITORY } from './domain/diagnosis.repository.js';
import { IMAGE_QUALITY_PORT } from './domain/image-quality.port.js';
import { BasicImageQualityProvider } from './infrastructure/basic-image-quality.provider.js';
import { ConfidencePolicyConfigService } from './infrastructure/confidence-policy.config.js';
import { PrismaDiagnosisRepository } from './infrastructure/prisma-diagnosis.repository.js';

@Module({
  imports: [AiGatewayModule, KnowledgeModule, MediaAssetsModule],
  controllers: [DiagnosisController],
  providers: [
    DiagnosisService,
    DiagnosisAnalysisHandler,
    ConfidencePolicyConfigService,
    {
      provide: DIAGNOSIS_REPOSITORY,
      useClass: PrismaDiagnosisRepository,
    },
    {
      provide: IMAGE_QUALITY_PORT,
      useClass: BasicImageQualityProvider,
    },
  ],
  exports: [DiagnosisService],
})
export class DiagnosisModule {}
