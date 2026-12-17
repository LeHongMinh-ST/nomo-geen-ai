import { Global, Module } from '@nestjs/common';
import { OutboxDispatcher } from './outbox.dispatcher.js';
import { OutboxService } from './outbox.service.js';
import { OutboxHandlers } from './outbox-handlers.js';

@Global()
@Module({
  providers: [OutboxService, OutboxHandlers, OutboxDispatcher],
  exports: [OutboxService, OutboxHandlers, OutboxDispatcher],
})
export class OutboxModule {}
