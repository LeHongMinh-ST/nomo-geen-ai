import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { NotificationCategory } from '@prisma/client';
import { OutboxHandlers } from '../../../shared/outbox/outbox-handlers.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import { NotificationsService } from './notifications.service.js';

@Injectable()
export class NotificationsConsumer implements OnModuleInit {
  constructor(
    private readonly handlers: OutboxHandlers,
    private readonly notifications: NotificationsService,
    private readonly households: HouseholdService,
  ) {}

  onModuleInit(): void {
    this.handlers.register('capture.committed', (event) =>
      this.onCaptureCommitted(event),
    );
    this.handlers.register('diagnosis.completed', (event) =>
      this.onDiagnosisCompleted(event),
    );
    this.handlers.register('weather.alert.raised', (event) =>
      this.onWeatherAlert(event),
    );
    this.handlers.register('care.task.due', (event) =>
      this.onCareTaskReminder(event, 'due'),
    );
    this.handlers.register('care.task.overdue', (event) =>
      this.onCareTaskReminder(event, 'overdue'),
    );
    this.handlers.register('safety.alert.raised', (event) =>
      this.onSafetyAlert(event),
    );
    this.handlers.register('safety.window.opened', (event) =>
      this.onSafetyWindowOpened(event),
    );
  }

  private async onSafetyWindowOpened(event: {
    householdId: string | null;
    payload: Record<string, unknown>;
  }): Promise<void> {
    if (!event.householdId) return;
    const windowId =
      typeof event.payload.windowId === 'string'
        ? event.payload.windowId
        : undefined;
    if (!windowId) return;
    const safeFrom =
      typeof event.payload.safeFrom === 'string'
        ? event.payload.safeFrom
        : undefined;
    const withholdDays =
      typeof event.payload.withholdDays === 'number'
        ? event.payload.withholdDays
        : undefined;
    await this.notifications.createForHousehold({
      householdId: event.householdId,
      category: 'SAFETY_ALERT',
      sourceEventId: `safety.window:${windowId}`,
      title: 'Bắt đầu thời gian cách ly',
      body:
        `Đã mở cửa sổ an toàn${withholdDays !== undefined ? ` ${withholdDays} ngày` : ''}` +
        `${safeFrom ? `, an toàn từ ${safeFrom}` : ''}. Không thu hoạch/xuất bán trước thời điểm an toàn.`,
      payloadRefs: {
        windowId,
        sourceEventId: event.payload.sourceEventId,
        eventId: event.payload.eventId,
        unitId: event.payload.unitId,
        safeFrom,
      },
    });
  }

  private async onCaptureCommitted(event: {
    householdId: string | null;
    payload: Record<string, unknown>;
  }): Promise<void> {
    if (!event.householdId) return;
    const commitId =
      typeof event.payload.commitId === 'string'
        ? event.payload.commitId
        : event.payload.sessionId;
    await this.notifications.createForHousehold({
      householdId: event.householdId,
      category: 'CAPTURE_SAVED',
      sourceEventId: `capture.commit:${String(commitId ?? 'unknown')}`,
      title: 'Đã lưu dữ liệu',
      body:
        typeof event.payload.summary === 'string' &&
        event.payload.summary.trim()
          ? event.payload.summary
          : 'Dữ liệu nhập liệu mới đã được lưu vào sổ sản xuất.',
      payloadRefs: {
        commitId,
        sessionId: event.payload.sessionId,
        createdRefs: event.payload.createdRefs,
      },
    });
  }

  private async onDiagnosisCompleted(event: {
    householdId: string | null;
    payload: Record<string, unknown>;
  }): Promise<void> {
    if (!event.householdId) return;
    const caseId =
      typeof event.payload.caseId === 'string'
        ? event.payload.caseId
        : undefined;
    if (!caseId) return;
    const needsRetake = event.payload.status === 'NEEDS_RETAKE';
    const retake = retakeNotice(
      event.payload.photoIssue,
      event.payload.subjectDomain,
    );
    const topCandidate =
      typeof event.payload.topCandidate === 'string'
        ? event.payload.topCandidate
        : null;
    await this.notifications.createForHousehold({
      householdId: event.householdId,
      category: 'DIAGNOSIS_RESULT',
      sourceEventId: `diagnosis:${caseId}`,
      title: needsRetake ? retake.title : 'Có kết quả chẩn đoán',
      body: needsRetake
        ? retake.body
        : topCandidate
          ? `Ứng viên hàng đầu: ${topCandidate}. Mở ứng dụng để xem chi tiết và nguồn.`
          : 'Đã có kết quả chẩn đoán. Mở ứng dụng để xem chi tiết.',
      payloadRefs: { caseId },
    });
  }

  private async onCareTaskReminder(
    event: {
      id: string;
      householdId: string | null;
      payload: Record<string, unknown>;
    },
    kind: 'due' | 'overdue',
  ): Promise<void> {
    if (!event.householdId) return;
    const payload = event.payload;
    const taskId =
      typeof payload.taskId === 'string' ? payload.taskId : undefined;
    const dueDate =
      typeof payload.dueDate === 'string' ? payload.dueDate : undefined;
    if (!taskId || !dueDate) return;
    const taskTitle =
      typeof payload.title === 'string' && payload.title.trim()
        ? payload.title.trim()
        : 'việc chăm sóc';
    const dueTime =
      typeof payload.dueTime === 'string' ? payload.dueTime : null;
    const safetyRequired = payload.safetyRequired === true;
    const category: NotificationCategory = safetyRequired
      ? 'SAFETY_ALERT'
      : 'CARE_REMINDER';
    const title = safetyRequired
      ? `Cần xử lý an toàn: ${taskTitle}`
      : kind === 'overdue'
        ? `Việc chăm sóc quá hạn: ${taskTitle}`
        : `Đến lịch chăm sóc: ${taskTitle}`;
    const body = safetyRequired
      ? `Việc "${taskTitle}" đến hạn ngày ${dueDate}${dueTime ? ` lúc ${dueTime}` : ''} cần xác nhận qua luồng an toàn trước khi hoàn thành.`
      : kind === 'overdue'
        ? `Việc "${taskTitle}" đến hạn ngày ${dueDate}${dueTime ? ` lúc ${dueTime}` : ''} và đang quá hạn. Hoàn thành hoặc dời lịch để cập nhật.`
        : `Hôm nay bạn cần: ${taskTitle}${dueTime ? ` lúc ${dueTime}` : ''}.`;
    await this.notifications.createForHousehold({
      householdId: event.householdId,
      category,
      // Kind is part of the dedupe key so an overdue alert can follow the due
      // reminder for the same task/date without being swallowed by dedupe.
      sourceEventId: `care.task:${taskId}:${dueDate}:${kind}`,
      title,
      body,
      payloadRefs: {
        taskId,
        careTaskId: taskId,
        planId: payload.planId,
        unitId: payload.unitId,
        dueDate,
        dueTime,
        taskType: payload.taskType,
        safetyRequired,
        action: safetyRequired ? 'SAFETY_FLOW' : 'COMPLETE',
        ...(safetyRequired ? { intent: 'record_input_application' } : {}),
      },
    });
  }

  private async onSafetyAlert(event: {
    id: string;
    householdId: string | null;
    payload: Record<string, unknown>;
  }): Promise<void> {
    if (!event.householdId) return;
    const payload = event.payload;
    const alertId =
      typeof payload.alertId === 'string'
        ? payload.alertId
        : typeof payload.windowId === 'string'
          ? payload.windowId
          : typeof payload.checkId === 'string'
            ? payload.checkId
            : event.id;
    const title =
      typeof payload.title === 'string' && payload.title.trim()
        ? payload.title.trim()
        : 'Cảnh báo an toàn';
    const body =
      typeof payload.message === 'string' && payload.message.trim()
        ? payload.message.trim()
        : typeof payload.body === 'string' && payload.body.trim()
          ? payload.body.trim()
          : 'Có cảnh báo an toàn mới cần bạn kiểm tra.';
    await this.notifications.createForHousehold({
      householdId: event.householdId,
      category: 'SAFETY_ALERT',
      sourceEventId: `safety:${String(alertId)}`,
      title,
      body,
      payloadRefs: {
        alertId,
        unitId: payload.unitId,
        taskId: payload.taskId,
        ...(typeof payload.taskId === 'string'
          ? { careTaskId: payload.taskId }
          : {}),
        windowId: payload.windowId,
        checkId: payload.checkId,
      },
      severity:
        typeof payload.severity === 'string' ? payload.severity : undefined,
    });
  }

  private async onWeatherAlert(event: {
    payload: Record<string, unknown>;
  }): Promise<void> {
    const alertId =
      typeof event.payload.alertId === 'string'
        ? event.payload.alertId
        : undefined;
    if (!alertId) return;
    const now = Date.now();
    const validFrom =
      typeof event.payload.validFrom === 'string'
        ? Date.parse(event.payload.validFrom)
        : Number.NaN;
    const validTo =
      typeof event.payload.validTo === 'string'
        ? Date.parse(event.payload.validTo)
        : Number.NaN;
    if (Number.isFinite(validFrom) && validFrom > now) return;
    if (Number.isFinite(validTo) && validTo <= now) return;
    const provinceCodes = asStringArray(event.payload.provinceCodes);
    const communeCodes = asStringArray(event.payload.communeCodes);
    const householdIds = await this.households.findActiveHouseholdIdsForAlert(
      provinceCodes,
      communeCodes,
    );
    const title =
      typeof event.payload.title === 'string'
        ? event.payload.title
        : 'Cảnh báo thời tiết';
    const message =
      typeof event.payload.message === 'string'
        ? event.payload.message
        : 'Có cảnh báo thời tiết mới tại khu vực của bạn.';
    const severity =
      typeof event.payload.severity === 'string'
        ? event.payload.severity
        : undefined;
    for (const householdId of householdIds) {
      await this.notifications.createForHousehold({
        householdId,
        category: 'WEATHER_ALERT',
        sourceEventId: `weather:${alertId}`,
        title,
        body: message,
        payloadRefs: { alertId },
        severity,
      });
    }
  }
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function retakeNotice(
  photoIssue: unknown,
  subjectDomain?: unknown,
): { title: string; body: string } {
  if (photoIssue === 'NOT_SUBJECT') {
    if (subjectDomain === 'LIVESTOCK') {
      return {
        title: 'Chưa thấy vật nuôi',
        body: 'Trong ảnh không thấy vật nuôi. Bạn chụp thẳng vào con vật cần xem nhé.',
      };
    }
    if (subjectDomain === 'AQUA') {
      return {
        title: 'Chưa thấy thuỷ sản',
        body: 'Trong ảnh không thấy thuỷ sản. Bạn chụp thẳng vào con cá, tôm cần xem nhé.',
      };
    }
    if (subjectDomain === 'CROP') {
      return {
        title: 'Chưa thấy cây trồng',
        body: 'Trong ảnh không thấy cây trồng. Bạn chụp thẳng vào cây trồng cần xem nhé.',
      };
    }
    return {
      title: 'Chưa thấy cây hay con vật',
      body: 'Trong ảnh không thấy cây hay con vật. Bạn chụp thẳng vào cây hoặc con vật cần xem nhé.',
    };
  }
  if (photoIssue === 'OUT_OF_CATALOG') {
    return {
      title: 'Chưa rõ bệnh',
      body: 'Ảnh rõ rồi nhưng chưa đủ để biết là bệnh gì. Bạn mở ra xem các dấu hiệu nhé.',
    };
  }
  return {
    title: 'Cần chụp lại ảnh',
    body: 'Ảnh chưa đủ rõ. Bạn chụp lại gần hơn, đủ sáng nhé.',
  };
}
