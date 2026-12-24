import type { CaptureRepository } from '../domain/capture.repository.js';

export async function appendSessionAssistant(
  repo: CaptureRepository,
  sessionId: string,
  turnIndex: number,
  question: string,
  options: Array<{ value: string; label: string }>,
  householdName?: string | null,
  meta?: Record<string, unknown>,
): Promise<void> {
  const turns = await repo.listTurns(sessionId);
  await repo.addTurn({
    sessionId,
    turnIndex: Math.max(turnIndex, turns.length),
    role: 'ASSISTANT',
    modality: 'SYSTEM',
    assistantQuestion: question,
    extractedSlots: { options, ...(meta ?? {}) },
    redactNames: [householdName],
  });
}

export async function recordSessionAuditVersions(
  repo: CaptureRepository,
  sessionId: string,
  versions: {
    policyVersion?: string;
    promptVersion?: string;
    kbVersion?: string;
    modelVersion?: string;
  },
): Promise<void> {
  await repo.updateSession(sessionId, {
    providerVersions: {
      policyVersion: versions.policyVersion ?? 'capture.policy.v1',
      promptVersion: versions.promptVersion ?? 'capture-intent.v1',
      kbVersion: versions.kbVersion ?? 'none',
      ...(versions.modelVersion ? { modelVersion: versions.modelVersion } : {}),
    },
  });
}
