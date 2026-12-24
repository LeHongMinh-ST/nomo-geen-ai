import { isIPv6 } from 'node:net';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { DomainError } from '../../../shared/errors/domain-error.js';

const WINDOW_MS = 60_000;
const MAX_PER_ADDRESS = 10;
const MAX_GLOBAL = 60;

export interface LoginRequestLike {
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
}

/** Cloudflare Tunnel sets cf-connecting-ip; fall back to the socket address. */
export function clientAddressOf(request: LoginRequestLike): string {
  const header = request.headers['cf-connecting-ip'];
  const raw = Array.isArray(header) ? header[0] : header;
  return normalizeClientAddress(raw?.trim() || request.ip || 'unknown');
}

/** IPv6 addresses collapse to their /64 network so one host cannot rotate. */
export function normalizeClientAddress(raw: string): string {
  const value =
    raw
      .trim()
      .split('%')[0]
      ?.replace(/^\[|\]$/g, '') ?? '';
  if (!isIPv6(value)) return value;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(value);
  if (mapped?.[1]) return mapped[1];
  const halves = value.split('::');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const missing = Math.max(0, 8 - left.length - right.length);
  const parts =
    halves.length > 1
      ? [...left, ...Array<string>(missing).fill('0'), ...right]
      : left;
  return `${parts
    .slice(0, 4)
    .map((part) => part.toLowerCase() || '0')
    .join(':')}::/64`;
}

@Injectable()
export class LoginRateLimitService {
  private readonly attempts = new Map<string, number[]>();
  private globalAttempts: number[] = [];

  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  /** Throws 429 before bcrypt when either window is full. */
  assertAllowed(address: string): void {
    const now = this.clock.now().getTime();
    const cutoff = now - WINDOW_MS;
    const key = normalizeClientAddress(address);
    const recent = (this.attempts.get(key) ?? []).filter(
      (timestamp) => timestamp > cutoff,
    );
    this.globalAttempts = this.globalAttempts.filter(
      (timestamp) => timestamp > cutoff,
    );
    if (
      recent.length >= MAX_PER_ADDRESS ||
      this.globalAttempts.length >= MAX_GLOBAL
    ) {
      throw new DomainError(
        'LOGIN_RATE_LIMITED',
        'Bạn thử đăng nhập quá nhanh. Vui lòng thử lại sau ít phút.',
        429,
      );
    }
    recent.push(now);
    this.globalAttempts.push(now);
    this.attempts.set(key, recent);
    if (this.attempts.size > 500) {
      for (const [candidate, timestamps] of this.attempts) {
        const alive = timestamps.filter((timestamp) => timestamp > cutoff);
        if (alive.length === 0) this.attempts.delete(candidate);
        else this.attempts.set(candidate, alive);
      }
    }
  }
}
