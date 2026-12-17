/**
 * Integration tests run only against a throwaway database whose name contains
 * "test" (set TEST_DATABASE_URL), never against the shared/dev database.
 */
export function integrationDatabaseUrl(): string | undefined {
  const raw = process.env.TEST_DATABASE_URL?.trim();
  if (!raw) return undefined;
  const database = new URL(raw).pathname.replace(/^\//, '');
  if (!/test/i.test(database)) {
    throw new Error(
      'TEST_DATABASE_URL phải trỏ tới database test riêng (tên chứa "test"); không dùng DB dev/shared.',
    );
  }
  return raw;
}
