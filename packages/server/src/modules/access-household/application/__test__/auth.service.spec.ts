import bcrypt from 'bcrypt';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type {
  AccessRepository,
  AccountRecord,
  HouseholdRecord,
} from '../../domain/household.js';
import { AuthService } from '../auth.service.js';
import type { TokenService } from '../token.service.js';

const ACCOUNT: AccountRecord = {
  id: '00000000-0000-7000-8000-000000000001',
  loginIdentifier: '0912345678',
  passwordHash: 'hashed-password',
  role: 'USER',
  status: 'ACTIVE',
  createdAt: new Date('2026-12-19T00:00:00.000Z'),
  updatedAt: new Date('2026-12-19T00:00:00.000Z'),
};

const HOUSEHOLD: HouseholdRecord = {
  id: '00000000-0000-7000-8000-000000000002',
  ownerAccountId: ACCOUNT.id,
  displayName: 'Nguyễn Thị Lan',
  provinceCode: '01',
  communeCode: '00001',
  textScale: 'normal',
  voiceEnabled: true,
  notifyWeather: true,
  notifyDiagnosis: true,
  notifyCapture: true,
  reminderEnabled: true,
  quietHoursStart: null,
  quietHoursEnd: null,
  safetyProfile: null,
  status: 'ACTIVE',
  createdAt: new Date('2026-12-19T00:00:00.000Z'),
  updatedAt: new Date('2026-12-19T00:00:00.000Z'),
};

const TOKENS = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  tokenType: 'Bearer' as const,
  expiresIn: 900,
};

interface AuthTestContext {
  repo: {
    findAccountByIdentifier: Mock;
    findAccountById: Mock;
    findHouseholdByOwnerAccountId: Mock;
    createAccountWithHousehold: Mock;
  };
  tokens: { issue: Mock };
  service: AuthService;
}

function createService(): AuthTestContext {
  const repo = {
    findAccountByIdentifier: vi.fn(),
    findAccountById: vi.fn(),
    findHouseholdByOwnerAccountId: vi.fn(),
    createAccountWithHousehold: vi.fn(),
  };
  const tokens = { issue: vi.fn().mockResolvedValue(TOKENS) };
  const service = new AuthService(
    repo as unknown as AccessRepository,
    tokens as unknown as TokenService,
  );
  return { repo, tokens, service };
}

describe('AuthService register', () => {
  let context: AuthTestContext;
  beforeEach(() => {
    context = createService();
    context.repo.findAccountByIdentifier.mockResolvedValue(null);
    context.repo.createAccountWithHousehold.mockImplementation(
      async (input: { loginIdentifier: string; displayName: string }) => ({
        account: {
          ...ACCOUNT,
          loginIdentifier: input.loginIdentifier,
        },
        household: {
          ...HOUSEHOLD,
          displayName: input.displayName,
        },
      }),
    );
  });

  it('normalizes inputs, hashes the password, creates the household and issues tokens', async () => {
    const input = {
      loginIdentifier: '84 912 345 678',
      password: 'MatKhau123',
      displayName: '  Nguyễn Thị Lan  ',
      provinceCode: ' 01 ',
      communeCode: ' 00001 ',
      deviceLabel: 'iPhone Safari',
    };

    const result = await context.service.register(input);

    expect(context.repo.findAccountByIdentifier).toHaveBeenCalledWith(
      '0912345678',
    );
    const created = context.repo.createAccountWithHousehold.mock.calls[0][0];
    expect(created).toMatchObject({
      loginIdentifier: '0912345678',
      displayName: 'Nguyễn Thị Lan',
      provinceCode: '01',
      communeCode: '00001',
    });
    expect(created.passwordHash).not.toBe('MatKhau123');
    expect(await bcrypt.compare('MatKhau123', created.passwordHash)).toBe(true);
    expect(context.tokens.issue).toHaveBeenCalledWith(
      expect.objectContaining({ id: ACCOUNT.id }),
      expect.objectContaining({ id: HOUSEHOLD.id }),
      'iPhone Safari',
    );
    expect(result).toEqual({
      ...TOKENS,
      account: {
        accountId: ACCOUNT.id,
        loginIdentifier: '0912345678',
        role: 'USER',
        status: 'ACTIVE',
      },
      household: {
        householdId: HOUSEHOLD.id,
        displayName: 'Nguyễn Thị Lan',
        provinceCode: '01',
        communeCode: '00001',
        textScale: 'normal',
        voiceEnabled: true,
        notifyWeather: true,
        notifyDiagnosis: true,
        notifyCapture: true,
        goals: [],
        sensitiveGroups: [],
      },
    });
    expect(JSON.stringify(result)).not.toContain(created.passwordHash);
  });

  it('lowercases email identifiers', async () => {
    await context.service.register({
      loginIdentifier: 'Lan@Example.COM ',
      password: 'MatKhau123',
      displayName: 'Lan',
      provinceCode: '01',
      communeCode: '00001',
    });
    expect(context.repo.findAccountByIdentifier).toHaveBeenCalledWith(
      'lan@example.com',
    );
  });

  it('rejects a duplicate login identifier with 409', async () => {
    context.repo.findAccountByIdentifier.mockResolvedValue(ACCOUNT);

    await expect(
      context.service.register({
        loginIdentifier: '0912345678',
        password: 'MatKhau123',
        displayName: 'Lan',
        provinceCode: '01',
        communeCode: '00001',
      }),
    ).rejects.toMatchObject({
      code: 'LOGIN_IDENTIFIER_TAKEN',
      httpStatus: 409,
    });
    expect(context.repo.createAccountWithHousehold).not.toHaveBeenCalled();
    expect(context.tokens.issue).not.toHaveBeenCalled();
  });

  it('rejects weak password, blank display name and valid location format', async () => {
    await expect(
      context.service.register({
        loginIdentifier: '0912345678',
        password: 'short',
        displayName: 'Lan',
        provinceCode: '01',
        communeCode: '00001',
      }),
    ).rejects.toMatchObject({ code: 'WEAK_PASSWORD', httpStatus: 400 });

    await expect(
      context.service.register({
        loginIdentifier: '0912345678',
        password: 'MatKhau123',
        displayName: '   ',
        provinceCode: '01',
        communeCode: '00001',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_DISPLAY_NAME', httpStatus: 400 });

    await expect(
      context.service.register({
        loginIdentifier: '0912345678',
        password: 'MatKhau123',
        displayName: 'Lan',
        provinceCode: 'x',
        communeCode: '00001',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_LOCATION', httpStatus: 400 });
    expect(context.repo.createAccountWithHousehold).not.toHaveBeenCalled();
  });

  it('rejects invalid login identifiers before touching the repository', async () => {
    await expect(
      context.service.register({
        loginIdentifier: '123',
        password: 'MatKhau123',
        displayName: 'Lan',
        provinceCode: '01',
        communeCode: '00001',
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_LOGIN_IDENTIFIER',
      httpStatus: 400,
    });
    expect(context.repo.findAccountByIdentifier).not.toHaveBeenCalled();
  });
});

describe('AuthService login and session reads', () => {
  let context: AuthTestContext;
  let passwordHash: string;

  beforeEach(async () => {
    context = createService();
    passwordHash = await bcrypt.hash('MatKhau123', 4);
  });

  it('logs in with a valid phone or email and issues a fresh session', async () => {
    context.repo.findAccountByIdentifier.mockResolvedValue({
      ...ACCOUNT,
      passwordHash,
    });
    context.repo.findHouseholdByOwnerAccountId.mockResolvedValue(HOUSEHOLD);

    const result = await context.service.login({
      loginIdentifier: '0912345678',
      password: 'MatKhau123',
      deviceLabel: 'Chrome',
    });

    expect(context.repo.findAccountByIdentifier).toHaveBeenCalledWith(
      '0912345678',
    );
    expect(context.tokens.issue).toHaveBeenCalledWith(
      expect.objectContaining({ id: ACCOUNT.id }),
      expect.objectContaining({ id: HOUSEHOLD.id }),
      'Chrome',
    );
    expect(result.account.accountId).toBe(ACCOUNT.id);
    expect(result.household.householdId).toBe(HOUSEHOLD.id);
    expect(result.refreshToken).toBe('refresh-1');
  });

  it('maps missing account and wrong password to INVALID_CREDENTIALS 401', async () => {
    context.repo.findAccountByIdentifier.mockResolvedValue(null);
    await expect(
      context.service.login({
        loginIdentifier: '0912345678',
        password: 'MatKhau123',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', httpStatus: 401 });

    context.repo.findAccountByIdentifier.mockResolvedValue({
      ...ACCOUNT,
      passwordHash,
    });
    await expect(
      context.service.login({
        loginIdentifier: '0912345678',
        password: 'SaiMatKhau123',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', httpStatus: 401 });
    expect(context.tokens.issue).not.toHaveBeenCalled();
  });

  it('rejects locked accounts and households that no longer exist', async () => {
    context.repo.findAccountByIdentifier.mockResolvedValue({
      ...ACCOUNT,
      passwordHash,
      status: 'LOCKED',
    });
    await expect(
      context.service.login({
        loginIdentifier: '0912345678',
        password: 'MatKhau123',
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_UNAVAILABLE', httpStatus: 401 });

    context.repo.findAccountByIdentifier.mockResolvedValue({
      ...ACCOUNT,
      passwordHash,
    });
    context.repo.findHouseholdByOwnerAccountId.mockResolvedValue(null);
    await expect(
      context.service.login({
        loginIdentifier: '0912345678',
        password: 'MatKhau123',
      }),
    ).rejects.toMatchObject({ code: 'HOUSEHOLD_NOT_FOUND', httpStatus: 401 });
  });

  it('returns only safe account data from me()', async () => {
    context.repo.findAccountById.mockResolvedValue(ACCOUNT);
    context.repo.findHouseholdByOwnerAccountId.mockResolvedValue(HOUSEHOLD);

    const result = await context.service.me(ACCOUNT.id);

    expect(result.account).toEqual({
      accountId: ACCOUNT.id,
      loginIdentifier: ACCOUNT.loginIdentifier,
      role: ACCOUNT.role,
      status: ACCOUNT.status,
    });
    expect(result).not.toHaveProperty('account.passwordHash');
    expect(result.household?.householdId).toBe(HOUSEHOLD.id);
  });
});
