import { Inject, Injectable } from '@nestjs/common';
import bcrypt from 'bcrypt';
import {
  badRequest,
  conflict,
  unauthorized,
} from '../../../shared/errors/domain-error.js';
import { normalizeAccountCredentials } from '../domain/account.js';
import {
  ACCESS_REPOSITORY,
  type AccessRepository,
  type AccountRecord,
  type HouseholdRecord,
  validateLocation,
} from '../domain/household.js';
import { TokenService } from './token.service.js';

export interface RegisterInput {
  loginIdentifier: string;
  password: string;
  displayName: string;
  provinceCode: string;
  communeCode: string;
  deviceLabel?: string;
}

export interface LoginInput {
  loginIdentifier: string;
  password: string;
  deviceLabel?: string;
}

export interface SafeAccount {
  accountId: string;
  loginIdentifier: string;
  role: AccountRecord['role'];
  status: AccountRecord['status'];
}

export interface SafeHousehold {
  householdId: string;
  displayName: string;
  provinceCode: string;
  communeCode: string;
  textScale: string;
  voiceEnabled: boolean;
  notifyWeather: boolean;
  notifyDiagnosis: boolean;
  notifyCapture: boolean;
  goals: string[];
  sensitiveGroups: string[];
}

const BCRYPT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    @Inject(ACCESS_REPOSITORY) private readonly repo: AccessRepository,
    private readonly tokens: TokenService,
  ) {}

  async register(input: RegisterInput) {
    const { loginIdentifier: identifier } = normalizeAccountCredentials({
      loginIdentifier: input.loginIdentifier,
      password: input.password,
    });
    const displayName = input.displayName.trim();
    if (!displayName) {
      throw badRequest('INVALID_DISPLAY_NAME', 'Tên hiển thị không được rỗng.');
    }
    const { provinceCode, communeCode } = validateLocation(
      input.provinceCode,
      input.communeCode,
    );
    const existing = await this.repo.findAccountByIdentifier(identifier);
    if (existing) {
      throw conflict(
        'LOGIN_IDENTIFIER_TAKEN',
        'Số điện thoại hoặc email này đã được đăng ký.',
      );
    }
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const { account, household } = await this.repo.createAccountWithHousehold({
      loginIdentifier: identifier,
      passwordHash,
      displayName,
      provinceCode,
      communeCode,
    });
    const authTokens = await this.tokens.issue(
      account,
      household,
      input.deviceLabel,
    );
    return {
      ...authTokens,
      account: toSafeAccount(account),
      household: toSafeHousehold(household),
    };
  }

  async login(input: LoginInput) {
    const { loginIdentifier: identifier } = normalizeAccountCredentials({
      loginIdentifier: input.loginIdentifier,
    });
    const account = await this.repo.findAccountByIdentifier(identifier);
    if (!account) {
      throw unauthorized(
        'INVALID_CREDENTIALS',
        'Số điện thoại/email hoặc mật khẩu không đúng.',
      );
    }
    const ok = await bcrypt.compare(input.password, account.passwordHash);
    if (!ok) {
      throw unauthorized(
        'INVALID_CREDENTIALS',
        'Số điện thoại/email hoặc mật khẩu không đúng.',
      );
    }
    if (account.status !== 'ACTIVE') {
      throw unauthorized(
        'ACCOUNT_UNAVAILABLE',
        'Tài khoản không còn hoạt động.',
      );
    }
    const household = await this.repo.findHouseholdByOwnerAccountId(account.id);
    if (!household) {
      throw unauthorized('HOUSEHOLD_NOT_FOUND', 'Không tìm thấy hộ.');
    }
    const authTokens = await this.tokens.issue(
      account,
      household,
      input.deviceLabel,
    );
    return {
      ...authTokens,
      account: toSafeAccount(account),
      household: toSafeHousehold(household),
    };
  }

  refresh(refreshToken: string) {
    return this.tokens.refresh(refreshToken);
  }

  logoutByRefreshToken(refreshToken: string) {
    return this.tokens.revokeByRefreshToken(refreshToken);
  }

  async me(accountId: string) {
    const account = await this.repo.findAccountById(accountId);
    if (!account) {
      throw unauthorized('ACCOUNT_UNAVAILABLE', 'Không tìm thấy tài khoản.');
    }
    const household = await this.repo.findHouseholdByOwnerAccountId(account.id);
    return {
      account: toSafeAccount(account),
      household: household ? toSafeHousehold(household) : null,
    };
  }
}

function toSafeAccount(account: AccountRecord): SafeAccount {
  return {
    accountId: account.id,
    loginIdentifier: account.loginIdentifier,
    role: account.role,
    status: account.status,
  };
}

function toSafeHousehold(household: HouseholdRecord): SafeHousehold {
  return {
    householdId: household.id,
    displayName: household.displayName,
    provinceCode: household.provinceCode,
    communeCode: household.communeCode,
    textScale: household.textScale,
    voiceEnabled: household.voiceEnabled,
    notifyWeather: household.notifyWeather,
    notifyDiagnosis: household.notifyDiagnosis,
    notifyCapture: household.notifyCapture,
    goals: Array.isArray(household.goals) ? household.goals : [],
    sensitiveGroups: Array.isArray(household.sensitiveGroups)
      ? household.sensitiveGroups
      : [],
  };
}
