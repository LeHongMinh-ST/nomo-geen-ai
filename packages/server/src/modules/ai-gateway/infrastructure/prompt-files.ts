import { readFileSync } from 'node:fs';

function readPrompt(file: string): string {
  return readFileSync(
    new URL(`./prompts/${file}`, import.meta.url),
    'utf8',
  ).trim();
}

/** LLM system prompts kept as plain text so they can be reviewed and changed without touching code. */
export const openAiSystemPrompts = {
  advisory: readPrompt('advisory-system.txt'),
  intent: readPrompt('intent-system.txt'),
  intentFollowUp: readPrompt('intent-follow-up.txt'),
  vision: readPrompt('vision-system.txt'),
} as const;
