import type { ExtractedIntent } from '../../../../platform/ai-gateway/domain/ai.ports.js';
import type {
  CaptureIntentCode,
  CaptureSessionContext,
} from '../../domain/capture.types.js';
import type { ExistingHouseholdProfile } from '../../domain/household-planner.js';

export interface CaptureUnitContext {
  id: string;
  speciesLabel: string;
  siteId: string;
  domain: string;
  status?: string;
  site: { id: string; name: string; type: string };
}

export interface BuildContext {
  text: string;
  item: ExtractedIntent;
  intent: CaptureIntentCode;
  source: 'user_voice' | 'user_text' | 'user_chip';
  confidence: number;
  sessionContext: CaptureSessionContext;
  householdId: string;
  modality: 'TEXT' | 'VOICE' | 'CHIP';
  existingHousehold?: ExistingHouseholdProfile;
  units: CaptureUnitContext[];
}
