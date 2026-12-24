import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AccessHouseholdModule } from './modules/access-household/access-household.module.js';
import { AdminAccessModule } from './modules/admin-access/admin-access.module.js';
import { AdvisoryModule } from './modules/advisory/advisory.module.js';
import { AssistantModule } from './modules/assistant/assistant.module.js';
import { BillingModule } from './modules/billing/billing.module.js';
import { CaptureModule } from './modules/capture/capture.module.js';
import { CarePlanningModule } from './modules/care-planning/care-planning.module.js';
import { DiagnosisModule } from './modules/diagnosis/diagnosis.module.js';
import { FarmRecordsModule } from './modules/farm-records/farm-records.module.js';
import { KnowledgeModule } from './modules/knowledge/knowledge.module.js';
import { NewsModule } from './modules/news/news.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { SafetyDecisionModule } from './modules/safety-decision/safety-decision.module.js';
import { WeatherModule } from './modules/weather/weather.module.js';
import { AiGatewayModule } from './platform/ai-gateway/ai-gateway.module.js';
import { MediaAssetsModule } from './platform/media-assets/media-assets.module.js';
import { SpeechModule } from './platform/speech/speech.module.js';
import { JwtAuthGuard } from './shared/auth/jwt-auth.guard.js';
import { SharedAuthModule } from './shared/auth/shared-auth.module.js';
import { ClockModule } from './shared/clock/clock.module.js';
import { validateEnv } from './shared/config/env.js';
import { DatabaseModule } from './shared/database/database.module.js';
import { OutboxModule } from './shared/outbox/outbox.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 180,
      },
    ]),
    DatabaseModule,
    ClockModule,
    OutboxModule,
    SharedAuthModule,
    AccessHouseholdModule,
    AdminAccessModule,
    BillingModule,
    KnowledgeModule,
    AiGatewayModule,
    AdvisoryModule,
    AssistantModule,
    MediaAssetsModule,
    DiagnosisModule,
    FarmRecordsModule,
    CarePlanningModule,
    CaptureModule,
    SpeechModule,
    WeatherModule,
    NewsModule,
    NotificationsModule,
    SafetyDecisionModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
