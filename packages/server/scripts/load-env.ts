import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export function loadProjectEnv(): void {
  if (typeof process.loadEnvFile !== 'function') return;
  for (const candidate of [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '../../.env'),
  ]) {
    if (!existsSync(candidate)) continue;
    try {
      process.loadEnvFile(candidate);
      return;
    } catch {
      // try next candidate; explicit environment still works
    }
  }
}
