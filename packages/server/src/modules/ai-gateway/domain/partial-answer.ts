import type { LlmAnswerDraft } from './ai.ports.js';

/**
 * The finished part of an answer whose JSON is still being written: whole
 * sentences of the conclusion and whole steps. A half sentence is held back,
 * because "phun 5" may still become "phun 50 ml".
 */
export function partialAnswer(json: string): LlmAnswerDraft | null {
  const start = json.indexOf('{');
  if (start < 0) return null;
  const closers: string[] = [];
  let inString = false;
  let end = json.length;
  for (let index = start; index < json.length; index += 1) {
    const char = json[index];
    if (inString) {
      if (char === '\\') {
        // An escape cut in half cannot be parsed yet.
        const length = json[index + 1] === 'u' ? 6 : 2;
        if (index + length > json.length) {
          end = index;
          break;
        }
        index += length - 1;
      } else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{') closers.push('}');
    else if (char === '[') closers.push(']');
    else if (char === '}' || char === ']') closers.pop();
  }
  let value: unknown;
  try {
    value = JSON.parse(
      `${json.slice(start, end)}${inString ? '"' : ''}${closers.reverse().join('')}`,
    );
  } catch {
    return null;
  }
  const record = value as Record<string, unknown>;
  const steps = strings(record.steps);
  let conclusion =
    typeof record.conclusion === 'string' ? record.conclusion : '';
  if (inString && Array.isArray(record.steps)) steps.pop();
  else if (inString) conclusion = wholeSentences(conclusion);
  if (!conclusion.trim()) return null;
  return {
    conclusion,
    steps,
    citedKnowledgeIds: strings(record.citedKnowledgeIds),
    citedChunkIds: strings(record.citedChunkIds),
  };
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/** Needs the space after the full stop, so "2." of "2.5 lít" does not count. */
function wholeSentences(text: string): string {
  return /^[\s\S]*[.!?](?=\s)/.exec(text)?.[0] ?? '';
}
