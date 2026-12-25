import { Readable } from 'node:stream';
import { toErrorBody } from '../../../shared/errors/http-exception.filter.js';
import { hideModel } from '../../../shared/http/hide-model.js';
import type { AssistantResponse } from '../domain/assistant.types.js';

/**
 * One assistant turn as server-sent events: `partial` carries the whole
 * answer so far, `done` the final response, `error` the usual error body.
 */
export function streamReply(
  run: (onPartial: (text: string) => void) => Promise<AssistantResponse>,
  path: string,
): Readable {
  const stream = new Readable({ read() {} });
  const send = (event: Record<string, unknown>) => {
    // The turn is still saved when the listener has gone.
    if (stream.destroyed) return;
    stream.push(`data: ${JSON.stringify(event, hideModel)}\n\n`);
  };
  void run((text) => send({ type: 'partial', text }))
    .then((response) => send({ type: 'done', response }))
    .catch((error: unknown) =>
      send({ type: 'error', error: toErrorBody(error, path) }),
    )
    .finally(() => {
      if (!stream.destroyed) stream.push(null);
    });
  return stream;
}
