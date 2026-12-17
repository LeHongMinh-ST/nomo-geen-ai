import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';

export interface SpeechMeta {
  provider?: string;
  modelVersion: string;
  promptVersion: string;
}

export interface TtsCacheEntry {
  mediaId: string;
  meta: SpeechMeta;
}

interface StoredTtsCacheEntry extends TtsCacheEntry {
  expiresAt: number;
}

// ponytail: in-process cache; move to Redis if TTS must be shared across replicas.
const MAX_CACHE_ENTRIES = 500;

@Injectable()
export class TtsCacheService {
  private readonly entries = new Map<string, StoredTtsCacheEntry>();

  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  get(key: string): TtsCacheEntry | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.clock.now().getTime()) {
      this.entries.delete(key);
      return undefined;
    }
    return { mediaId: entry.mediaId, meta: entry.meta };
  }

  set(key: string, entry: TtsCacheEntry, ttlMs: number): void {
    if (ttlMs <= 0) return;
    if (!this.entries.has(key) && this.entries.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, {
      ...entry,
      expiresAt: this.clock.now().getTime() + ttlMs,
    });
  }

  delete(key: string): void {
    this.entries.delete(key);
  }
}
