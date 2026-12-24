import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { MediaAssetsModule } from '../media-assets/media-assets.module.js';
import { SpeechController } from './api/speech.controller.js';
import { SpeechService } from './application/speech.service.js';
import { TtsCacheService } from './application/tts-cache.service.js';

@Module({
  imports: [AiGatewayModule, MediaAssetsModule],
  controllers: [SpeechController],
  providers: [SpeechService, TtsCacheService],
  exports: [SpeechService],
})
export class SpeechModule {}
