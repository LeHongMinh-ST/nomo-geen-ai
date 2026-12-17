import { Injectable } from '@nestjs/common';
import type { OutboxHandler } from './outbox.types.js';

@Injectable()
export class OutboxHandlers {
  private readonly handlers = new Map<string, OutboxHandler[]>();

  register(type: string, handler: OutboxHandler): void {
    const current = this.handlers.get(type) ?? [];
    current.push(handler);
    this.handlers.set(type, current);
  }

  of(type: string): OutboxHandler[] {
    return this.handlers.get(type) ?? [];
  }

  types(): string[] {
    return [...this.handlers.keys()];
  }
}
