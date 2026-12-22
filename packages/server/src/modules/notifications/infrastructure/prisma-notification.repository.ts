import { Injectable } from '@nestjs/common';
import {
  type NotificationCategory,
  type NotificationPriority,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import type { NotificationRepository } from '../domain/notification.repository.js';

const json = (value: unknown): Prisma.InputJsonValue =>
  (value ?? {}) as Prisma.InputJsonValue;

@Injectable()
export class PrismaNotificationRepository implements NotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createUnique(input: {
    householdId: string;
    category: NotificationCategory;
    priority: NotificationPriority;
    title: string;
    body: string;
    payloadRefs: Record<string, unknown>;
    sourceEventId: string;
  }) {
    const existing = await this.prisma.notification.findUnique({
      where: {
        householdId_sourceEventId_category: {
          householdId: input.householdId,
          sourceEventId: input.sourceEventId,
          category: input.category,
        },
      },
    });
    if (existing) return { notification: existing, created: false };
    try {
      const notification = await this.prisma.notification.create({
        data: {
          id: uuidv7(),
          householdId: input.householdId,
          category: input.category,
          priority: input.priority,
          title: input.title,
          body: input.body,
          payloadRefs: json(input.payloadRefs),
          sourceEventId: input.sourceEventId,
        },
      });
      return { notification, created: true };
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        const raced = await this.prisma.notification.findUnique({
          where: {
            householdId_sourceEventId_category: {
              householdId: input.householdId,
              sourceEventId: input.sourceEventId,
              category: input.category,
            },
          },
        });
        if (raced) return { notification: raced, created: false };
      }
      throw error;
    }
  }

  list(householdId: string) {
    return this.prisma.notification.findMany({
      where: { householdId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  countUnread(householdId: string) {
    return this.prisma.notification.count({
      where: { householdId, readAt: null },
    });
  }

  findById(id: string) {
    return this.prisma.notification.findUnique({ where: { id } });
  }

  markRead(id: string) {
    return this.prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(householdId: string, categories?: NotificationCategory[]) {
    const result = await this.prisma.notification.updateMany({
      where: {
        householdId,
        readAt: null,
        ...(categories ? { category: { in: categories } } : {}),
      },
      data: { readAt: new Date() },
    });
    return result.count;
  }

  async deleteAll(householdId: string, categories?: NotificationCategory[]) {
    const result = await this.prisma.notification.deleteMany({
      where: {
        householdId,
        ...(categories ? { category: { in: categories } } : {}),
      },
    });
    return result.count;
  }
}
