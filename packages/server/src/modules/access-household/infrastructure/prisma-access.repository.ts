import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/utils/uuid-v7.js';
import type {
  AccessRepository,
  AccountRecord,
  AuthSessionRecord,
  ConsentRecord,
  CreateAccountHouseholdInput,
  HouseholdPreferences,
  HouseholdRecord,
} from '../domain/household.js';
import { DEFAULT_PREFERENCES } from '../domain/household.js';

@Injectable()
export class PrismaAccessRepository implements AccessRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAccountById(id: string): Promise<AccountRecord | null> {
    return this.prisma.account.findUnique({ where: { id } });
  }

  findAccountByIdentifier(identifier: string): Promise<AccountRecord | null> {
    return this.prisma.account.findUnique({
      where: { loginIdentifier: identifier },
    });
  }

  async createAccountWithHousehold(
    input: CreateAccountHouseholdInput,
  ): Promise<{ account: AccountRecord; household: HouseholdRecord }> {
    return this.prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          id: uuidv7(),
          loginIdentifier: input.loginIdentifier,
          passwordHash: input.passwordHash,
          role: input.role ?? 'USER',
        },
      });
      const household = await tx.household.create({
        data: {
          id: uuidv7(),
          ownerAccountId: account.id,
          displayName: input.displayName,
          provinceCode: input.provinceCode,
          communeCode: input.communeCode,
          ...DEFAULT_PREFERENCES,
        },
      });
      return { account, household };
    });
  }

  updateHouseholdProfile(
    householdId: string,
    displayName: string,
  ): Promise<HouseholdRecord> {
    return this.prisma.household.update({
      where: { id: householdId },
      data: { displayName },
    });
  }

  updateHouseholdLocation(
    householdId: string,
    provinceCode: string,
    communeCode: string,
  ): Promise<HouseholdRecord> {
    return this.prisma.household.update({
      where: { id: householdId },
      data: { provinceCode, communeCode },
    });
  }

  updateHouseholdPreferences(
    householdId: string,
    preferences: HouseholdPreferences,
  ): Promise<HouseholdRecord> {
    return this.prisma.household.update({
      where: { id: householdId },
      data: preferences,
    });
  }

  findHouseholdByOwnerAccountId(
    accountId: string,
  ): Promise<HouseholdRecord | null> {
    return this.prisma.household.findUnique({
      where: { ownerAccountId: accountId },
    });
  }

  findHouseholdById(householdId: string): Promise<HouseholdRecord | null> {
    return this.prisma.household.findUnique({ where: { id: householdId } });
  }

  async findHouseholdIdsByLocation(
    provinceCode: string,
    communeCode?: string,
  ): Promise<string[]> {
    const rows = await this.prisma.household.findMany({
      where: {
        provinceCode,
        ...(communeCode ? { communeCode } : {}),
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  listConsents(householdId: string): Promise<ConsentRecord[]> {
    return this.prisma.consent.findMany({
      where: { householdId },
      orderBy: { createdAt: 'desc' },
    });
  }

  grantConsent(
    householdId: string,
    type: ConsentRecord['type'],
    version: string,
  ): Promise<ConsentRecord> {
    return this.prisma.consent.create({
      data: {
        id: uuidv7(),
        householdId,
        type,
        version,
        grantedAt: new Date(),
      },
    });
  }

  async revokeConsent(
    householdId: string,
    type: ConsentRecord['type'],
  ): Promise<ConsentRecord | null> {
    const active = await this.prisma.consent.findFirst({
      where: { householdId, type, grantedAt: { not: null }, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!active) return null;
    return this.prisma.consent.update({
      where: { id: active.id },
      data: { revokedAt: new Date() },
    });
  }

  createSession(input: {
    accountId: string;
    tokenHash: string;
    expiresAt: Date;
    deviceLabel?: string;
  }): Promise<AuthSessionRecord> {
    return this.prisma.authSession.create({
      data: {
        id: uuidv7(),
        accountId: input.accountId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        deviceLabel: input.deviceLabel,
      },
    });
  }

  findSessionByTokenHash(tokenHash: string): Promise<AuthSessionRecord | null> {
    return this.prisma.authSession.findUnique({ where: { tokenHash } });
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async rotateSession(
    sessionId: string,
    expectedTokenHash: string,
    newTokenHash: string,
    expiresAt: Date,
  ): Promise<boolean> {
    const result = await this.prisma.authSession.updateMany({
      where: {
        id: sessionId,
        tokenHash: expectedTokenHash,
        revokedAt: null,
      },
      data: { tokenHash: newTokenHash, expiresAt, lastUsedAt: new Date() },
    });
    return result.count === 1;
  }
}
