import { readFileSync } from 'node:fs';
import { sha256Hex } from '../../../shared/text/text.util.js';

function readPrompt(file: string): string {
  return readFileSync(
    new URL(`./prompts/${file}`, import.meta.url),
    'utf8',
  ).trim();
}

export interface SystemPrompt {
  text: string;
  version: string;
}

/** Every system prompt ends with it, so a new prompt cannot forget it. */
const LANGUAGE_RULE = readPrompt('language-rule.txt');

function systemPrompt(name: string, file: string): SystemPrompt {
  const text = `${readPrompt(file)}\n\n${LANGUAGE_RULE}`;
  return { text, version: promptVersion(name, text) };
}

/** Text added to a system prompt that already carries the language rule. */
function promptSuffix(name: string, file: string): SystemPrompt {
  const text = readPrompt(file);
  return { text, version: promptVersion(name, text) };
}

/** Version follows the content, so a log can never disagree with the prompt used. */
export function promptVersion(name: string, text: string): string {
  return `${name}.${sha256Hex(text).slice(0, 8)}`;
}

export function withPromptSuffix(
  prompt: SystemPrompt,
  suffix: string,
  name = prompt.version.split('.')[0] ?? 'prompt',
): SystemPrompt {
  if (!suffix) return prompt;
  const text = `${prompt.text} ${suffix}`;
  return { text, version: promptVersion(name, text) };
}

/** LLM system prompts kept as plain text so they can be reviewed and changed without touching code. */
export const openAiSystemPrompts = {
  advisory: systemPrompt('openai-advisory', 'advisory-system.txt'),
  intent: systemPrompt('openai-intent', 'intent-system.txt'),
  intentFollowUp: promptSuffix(
    'openai-intent-follow-up',
    'intent-follow-up.txt',
  ),
  vision: systemPrompt('openai-vision', 'vision-system.txt'),
  visionWebSearch: systemPrompt(
    'openai-vision-web-search',
    'vision-web-search-system.txt',
  ),
  plan: systemPrompt('openai-plan', 'plan-system.txt'),
  webAdvisory: systemPrompt('openai-web-advisory', 'web-advisory-system.txt'),
} as const;
