import { describe, expect, it, vi } from 'vitest';
import { CaptureDraftBuilder } from '../capture-draft-builder.js';
import { describeDrafts } from '../capture-support.js';

describe('CaptureDraftBuilder care events', () => {
  it('saves yesterday care events on yesterday and shows the date on confirm', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T03:00:00.000Z'));
    try {
      const builder = new CaptureDraftBuilder(
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
      );
      const drafts = await builder.buildDrafts({
        text: 'Hôm qua tôi tưới rau',
        item: {
          intent: 'log_care_event',
          slots: { eventType: 'watering' },
          confidence: 0.85,
          rawQuote: 'Hôm qua tôi tưới rau',
        },
        intent: 'log_care_event',
        source: 'user_text',
        confidence: 0.85,
        sessionContext: { unitId: 'unit-1', siteId: 'site-1' },
        householdId: 'household-1',
        modality: 'TEXT',
        units: [
          {
            id: 'unit-1',
            speciesLabel: 'Cải ngọt',
            siteId: 'site-1',
            domain: 'CROP',
            site: { id: 'site-1', name: 'Luống Cải ngọt', type: 'LUONG' },
          },
        ],
      });
      const event = drafts.find((draft) => draft.entityType === 'EVENT_LOG');
      expect(event?.payload.occurredAt).toBe('2026-12-21T16:59:00.000Z');
      expect(event?.payload.timePrecision).toBe('DAY');
      expect(describeDrafts(drafts)).toContain('21/12/2026');
    } finally {
      vi.useRealTimers();
    }
  });
});
