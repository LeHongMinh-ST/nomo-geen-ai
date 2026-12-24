import type { ConfigService } from '@nestjs/config';

export function readConfiguredEnv(
  config: ConfigService,
  key: string | undefined,
): string | undefined {
  if (!key) return undefined;
  const configured = config.get<string>(key);
  if (configured && configured.trim().length > 0) return configured;
  const processValue = process.env[key];
  return processValue && processValue.trim().length > 0
    ? processValue
    : undefined;
}
