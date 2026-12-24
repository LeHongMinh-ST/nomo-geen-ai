import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../../platform/ai-gateway/ai-gateway.module.js';
import { MediaAssetsModule } from '../../platform/media-assets/media-assets.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { SafetyDecisionModule } from '../safety-decision/safety-decision.module.js';
import { DiagnosisController } from './api/diagnosis.controller.js';
import { CropRouterService } from './application/crop-router.service.js';
import { DiagnosisService } from './application/diagnosis.service.js';
import { DiagnosisAnalysisHandler } from './application/diagnosis-analysis.handler.js';
import { DIAGNOSIS_REPOSITORY } from './domain/diagnosis.repository.js';
import { DIAGNOSIS_HEALTH_READ_PORT } from './domain/diagnosis-health.port.js';
import { DIAGNOSIS_SAFETY_READ_PORT } from './domain/diagnosis-safety.port.js';
import { IMAGE_QUALITY_PORT } from './domain/image-quality.port.js';
import { BasicImageQualityProvider } from './infrastructure/basic-image-quality.provider.js';
import { ConfidencePolicyConfigService } from './infrastructure/confidence-policy.config.js';
import { PrismaDiagnosisRepository } from './infrastructure/prisma-diagnosis.repository.js';
import { PrismaDiagnosisHealthReader } from './infrastructure/prisma-diagnosis-health.reader.js';
import { PrismaDiagnosisSafetyAdapter } from './infrastructure/prisma-diagnosis-safety.adapter.js';

@Module({
  imports: [
    AiGatewayModule,
    BillingModule,
    KnowledgeModule,
    MediaAssetsModule,
    SafetyDecisionModule,
  ],
  controllers: [DiagnosisController],
  providers: [
    DiagnosisService,
    DiagnosisAnalysisHandler,
    CropRouterService,
    ConfidencePolicyConfigService,
    {
      provide: DIAGNOSIS_REPOSITORY,
      useClass: PrismaDiagnosisRepository,
    },
    {
      provide: IMAGE_QUALITY_PORT,
      useClass: BasicImageQualityProvider,
    },
    {
      provide: DIAGNOSIS_HEALTH_READ_PORT,
      useClass: PrismaDiagnosisHealthReader,
    },
    {
      provide: DIAGNOSIS_SAFETY_READ_PORT,
      useClass: PrismaDiagnosisSafetyAdapter,
    },
  ],
  exports: [DiagnosisService, DIAGNOSIS_HEALTH_READ_PORT],
})
export class DiagnosisModule {}
