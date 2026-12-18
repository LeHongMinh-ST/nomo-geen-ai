import { Module } from '@nestjs/common';
import { AccessHouseholdModule } from '../access-household/access-household.module.js';
import { AdvisoryModule } from '../advisory/advisory.module.js';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { CaptureModule } from '../capture/capture.module.js';
import { AssistantController } from './api/assistant.controller.js';
import { AssistantService } from './application/assistant.service.js';
import { ContextBuilder } from './application/context-builder.service.js';
import { AssistantPortsModule } from './assistant-ports.module.js';

@Module({
  imports: [
    AccessHouseholdModule,
    AdvisoryModule,
    AiGatewayModule,
    CaptureModule,
    AssistantPortsModule,
  ],
  controllers: [AssistantController],
  providers: [AssistantService, ContextBuilder],
  exports: [AssistantService, ContextBuilder],
})
export class AssistantModule {}
