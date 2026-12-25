const MODEL_FIELDS = new Set(['modelVersion', 'promptVersion']);

/**
 * `JSON.stringify` replacer for everything sent to a client: which AI model
 * wrote an answer stays in the database and logs.
 */
export function hideModel(key: string, value: unknown): unknown {
  return MODEL_FIELDS.has(key) ? undefined : value;
}
