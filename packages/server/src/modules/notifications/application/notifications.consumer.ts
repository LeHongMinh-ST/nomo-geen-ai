import { Injectable, type OnModuleInit } from '@nestjs/common';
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
    const topCandidate =
      typeof event.payload.topCandidate === 'string'
        ? event.payload.topCandidate
        : null;
    await this.notifications.createForHousehold({
      householdId: event.householdId,
      category: 'DIAGNOSIS_RESULT',
      sourceEventId: `diagnosis:${caseId}`,
      title: needsRetake ? 'Cần chụp lại ảnh' : 'Có kết quả chẩn đoán',
      body: needsRetake
        ? 'Ảnh chưa đủ rõ hoặc chưa đủ tin cậy. Hãy chụp lại gần cây hơn.'
        : topCandidate
          ? `Ứng viên hàng đầu: ${topCandidate}. Mở ứng dụng để xem chi tiết và nguồn.`
          : 'Đã có kết quả chẩn đoán. Mở ứng dụng để xem chi tiết.',
      payloadRefs: { caseId },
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
    const provinceCodes = asStringArray(event.payload.provinceCodes);
    const communeCodes = asStringArray(event.payload.communeCodes);
    const householdIds = new Set<string>();
    if (communeCodes.length > 0 && provinceCodes.length > 0) {
      for (const provinceCode of provinceCodes) {
        for (const communeCode of communeCodes) {
          const ids = await this.households.findHouseholdIdsByLocation(
            provinceCode,
            communeCode,
          );
          for (const id of ids) householdIds.add(id);
        }
      }
    } else if (provinceCodes.length > 0) {
      for (const provinceCode of provinceCodes) {
        const ids =
          await this.households.findHouseholdIdsByLocation(provinceCode);
        for (const id of ids) householdIds.add(id);
      }
    }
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
