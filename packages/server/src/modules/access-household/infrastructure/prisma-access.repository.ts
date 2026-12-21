import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { isSensitiveGroup } from '../../../shared/household-profile.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import type {
  AccessRepository,
  AccountRecord,
  AuthSessionRecord,
  ConsentRecord,
  CreateAccountHouseholdInput,
  HouseholdPreferences,
  HouseholdProfilePatch,
  HouseholdRecord,
} from '../domain/household.js';
import { DEFAULT_PREFERENCES } from '../domain/household.js';

/** Legacy safetyProfile.groups -> canonical sensitiveGroups. */
function sensitiveGroupsFromSafetyProfile(
  value: Record<string, unknown> | null | undefined,
): string[] | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined;
  const groups = value.groups;
  if (!Array.isArray(groups)) return undefined;
  const valid = groups
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().toLowerCase())
    .filter(isSensitiveGroup);
  return [...new Set(valid)];
}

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
          goals: [],
          sensitiveGroups: [],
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

  updateHouseholdSafetyProfile(
    householdId: string,
    safetyProfile: Record<string, unknown> | null,
  ): Promise<HouseholdRecord> {
    const groups = sensitiveGroupsFromSafetyProfile(safetyProfile);
    return this.prisma.household.update({
      where: { id: householdId },
      data: {
        safetyProfile:
          safetyProfile === null
            ? Prisma.DbNull
            : (safetyProfile as Prisma.InputJsonValue),
        ...(safetyProfile === null
          ? { sensitiveGroups: [] }
          : groups
            ? { sensitiveGroups: groups }
            : {}),
      },
    });
  }

  updateHouseholdDetails(
    householdId: string,
    patch: HouseholdProfilePatch,
  ): Promise<HouseholdRecord> {
    return this.prisma.household.update({
      where: { id: householdId },
      data: {
        ...(patch.displayName !== undefined
          ? { displayName: patch.displayName }
          : {}),
        ...(patch.provinceCode !== undefined
          ? { provinceCode: patch.provinceCode }
          : {}),
        ...(patch.communeCode !== undefined
          ? { communeCode: patch.communeCode }
          : {}),
        ...(patch.goals !== undefined ? { goals: patch.goals } : {}),
        ...(patch.sensitiveGroups !== undefined
          ? { sensitiveGroups: patch.sensitiveGroups }
          : {}),
      },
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

  async listActiveLocations(): Promise<
    Array<{ provinceCode: string; communeCode: string }>
  > {
    const rows = await this.prisma.household.findMany({
      where: { status: 'ACTIVE' },
      distinct: ['provinceCode', 'communeCode'],
      select: { provinceCode: true, communeCode: true },
      orderBy: [{ provinceCode: 'asc' }, { communeCode: 'asc' }],
    });
    return rows;
  }

  async findActiveHouseholdIdsForAlert(
    provinceCodes: string[],
    communeCodes: string[],
  ): Promise<string[]> {
    const communes = communeCodes.map((code) => code.toUpperCase());
    const provinces = provinceCodes.map((code) => code.toUpperCase());
    const rows = await this.prisma.household.findMany({
      where: {
        status: 'ACTIVE',
        ...(provinces.length > 0 ? { provinceCode: { in: provinces } } : {}),
        ...(communes.length > 0 ? { communeCode: { in: communes } } : {}),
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
