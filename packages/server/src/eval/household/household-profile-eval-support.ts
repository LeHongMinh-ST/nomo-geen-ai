import type { AssistantResponse } from '../../modules/assistant/domain/assistant.types.js';
import type { EvalActor, EvalWorld } from '../golden/fixtures.js';

export function responseText(response: AssistantResponse): string {
  return (
    response.answer?.text ??
    response.clarification?.question ??
    response.blockedReason ??
    ''
  );
}

export async function confirmProposal(
  world: EvalWorld,
  actor: EvalActor['actor'],
  response: AssistantResponse,
  idempotencyKey: string,
) {
  if (!response.captureSessionId || response.draftVersion === undefined) {
    throw new Error('Proposal response missing capture session/draft version');
  }
  return world.services.capture.confirm(actor, response.captureSessionId, {
    draftVersion: response.draftVersion,
    idempotencyKey,
  });
}
