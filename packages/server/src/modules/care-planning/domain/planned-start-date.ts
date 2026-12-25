import { badRequest } from '../../../shared/errors/domain-error.js';

/** A crop that is only planned may start later, but not years ahead. */
export function assertPlannedStartDate(date: Date, now = new Date()): void {
  if (Number.isNaN(date.getTime())) {
    throw badRequest('INVALID_START_DATE', 'Ngày bắt đầu không hợp lệ.');
  }
  if (date.getTime() > now.getTime() + 366 * 24 * 60 * 60 * 1000) {
    throw badRequest(
      'START_DATE_TOO_FAR',
      'Ngày dự kiến trồng không được quá một năm kể từ hôm nay.',
    );
  }
}
