import { Module } from '@nestjs/common';
import { AiCallLogService } from './application/ai-call-log.service.js';
import { AiGatewayService } from './application/ai-gateway.service.js';
import { ModelRouterService } from './application/model-router.service.js';
import { ProviderRegistry } from './application/provider-registry.service.js';
import {
  ASR_PORT,
  EMBEDDING_PORT,
  INTENT_EXTRACTION_PORT,
  LLM_PORT,
  RERANKER_PORT,
  TOOL_PLANNER_PORT,
  TTS_PORT,
  VISION_ANALYZER_PORT,
} from './domain/ai.tokens.js';
import { AiRoutingConfigService } from './infrastructure/config/ai-routing.config.js';

@Module({
  providers: [
    AiRoutingConfigService,
    AiCallLogService,
    ProviderRegistry,
    ModelRouterService,
    AiGatewayService,
    { provide: LLM_PORT, useExisting: AiGatewayService },
    { provide: INTENT_EXTRACTION_PORT, useExisting: AiGatewayService },
    { provide: VISION_ANALYZER_PORT, useExisting: AiGatewayService },
    { provide: EMBEDDING_PORT, useExisting: AiGatewayService },
    { provide: RERANKER_PORT, useExisting: AiGatewayService },
    { provide: ASR_PORT, useExisting: AiGatewayService },
    { provide: TTS_PORT, useExisting: AiGatewayService },
    { provide: TOOL_PLANNER_PORT, useExisting: AiGatewayService },
  ],
  exports: [
    AiGatewayService,
    AiRoutingConfigService,
    LLM_PORT,
    INTENT_EXTRACTION_PORT,
    VISION_ANALYZER_PORT,
    EMBEDDING_PORT,
    RERANKER_PORT,
    ASR_PORT,
    TTS_PORT,
    TOOL_PLANNER_PORT,
  ],
})
export class AiGatewayModule {}
