export const KNOWLEDGE_CHUNKER_VERSION = '2026.12.3';

export interface KnowledgeChunkSource {
  title: string;
  summary: string;
  content: unknown;
}

export interface KnowledgeChunkerPolicy {
  version: string;
  maxChars: number;
  /** Approximate token budget (Vietnamese text ≈ 4 chars/token). */
  maxTokens: number;
  overlapChars: number;
  maxChunks: number;
  includeTitleInChunk: boolean;
}

export const DEFAULT_KNOWLEDGE_CHUNKER_POLICY: Readonly<KnowledgeChunkerPolicy> =
  {
    version: KNOWLEDGE_CHUNKER_VERSION,
    maxChars: 900,
    maxTokens: 220,
    overlapChars: 120,
    maxChunks: 200,
    includeTitleInChunk: true,
  };

export interface KnowledgeChunkDraft {
  text: string;
  metadata: {
    chunkIndex: number;
    title: string;
    section?: string;
    sections?: string[];
    charCount: number;
    chunkerVersion: string;
  };
}

export interface KnowledgeChunkingResult {
  chunks: KnowledgeChunkDraft[];
  warnings: string[];
  truncated: boolean;
}

interface ContentUnit {
  text: string;
  section: string;
}

interface ContentBlock {
  text: string;
  section?: string;
  heading?: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function extractBlocks(content: unknown): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  if (typeof content === 'string') {
    const trimmed = content.trim();
    if (trimmed) blocks.push({ text: trimmed });
    return blocks;
  }
  if (!Array.isArray(content)) return blocks;
  for (const raw of content) {
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (trimmed) blocks.push({ text: trimmed });
      continue;
    }
    const record = asRecord(raw);
    if (!record) continue;
    const type = typeof record.type === 'string' ? record.type : '';
    const text =
      typeof record.text === 'string'
        ? record.text
        : typeof record.content === 'string'
          ? record.content
          : '';
    if (!text.trim()) continue;
    const isHeading =
      type === 'heading' || type === 'section' || type === 'title';
    if (isHeading) {
      blocks.push({ text: text.trim(), heading: true });
      continue;
    }
    const explicitSection =
      typeof record.section === 'string' && record.section.trim()
        ? record.section.trim()
        : undefined;
    blocks.push({ text: text.trim(), section: explicitSection });
  }
  return blocks;
}

function splitLongText(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];
  const sentences = trimmed.match(/[.!?;:]*[^.!?;:]+[.!?;:]*|[.!?;:]+/g) ?? [
    trimmed,
  ];
  const pieces: string[] = [];
  let current = '';
  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if (sentence.length > maxChars) {
      if (current) {
        pieces.push(current);
        current = '';
      }
      for (let offset = 0; offset < sentence.length; offset += maxChars) {
        pieces.push(sentence.slice(offset, offset + maxChars));
      }
      continue;
    }
    const next = current ? `${current} ${sentence}` : sentence;
    if (next.length > maxChars) {
      if (current) pieces.push(current);
      current = sentence;
    } else {
      current = next;
    }
  }
  if (current) pieces.push(current);
  return pieces.length > 0 ? pieces : [trimmed.slice(0, maxChars)];
}

function buildUnits(
  item: KnowledgeChunkSource,
  maxChars: number,
): ContentUnit[] {
  const units: ContentUnit[] = [];
  const summary = item.summary?.trim();
  if (summary) {
    for (const piece of splitLongText(summary, maxChars)) {
      units.push({ text: piece, section: 'Tóm tắt' });
    }
  }
  let currentSection = 'Nội dung';
  for (const block of extractBlocks(item.content)) {
    if (block.heading) {
      currentSection = block.text;
      // Keep the heading text in units so no source text is dropped.
      for (const piece of splitLongText(block.text, maxChars)) {
        units.push({ text: piece, section: currentSection });
      }
      continue;
    }
    const section = block.section ?? currentSection;
    if (block.section) currentSection = block.section;
    for (const paragraph of block.text.split(/\n+/)) {
      const trimmed = paragraph.trim();
      if (!trimmed) continue;
      for (const piece of splitLongText(trimmed, maxChars)) {
        units.push({ text: piece, section });
      }
    }
  }
  return units;
}

function overlapTail(text: string, maxChars: number): string {
  if (maxChars <= 0 || !text) return '';
  if (text.length <= maxChars) return text;
  const tail = text.slice(-maxChars);
  const firstSpace = tail.indexOf(' ');
  return firstSpace > 0 ? tail.slice(firstSpace + 1) : tail;
}

function buildTitlePrefix(
  title: string,
  includeTitle: boolean,
  maxChars: number,
): string {
  if (!includeTitle || !title) return '';
  const minBodyChars = Math.max(1, Math.min(120, Math.floor(maxChars / 2)));
  const maxTitleChars = maxChars - minBodyChars - 1;
  if (maxTitleChars <= 0) return '';
  if (title.length <= maxTitleChars) return `${title}\n`;
  if (maxTitleChars === 1) return '…\n';
  return `${title.slice(0, maxTitleChars - 1).trimEnd()}…\n`;
}

/**
 * Deterministic, lossless (except controlled overlap) chunker.
 * It never silently drops chunks: callers must inspect `truncated`.
 */
export function chunkKnowledgeItem(
  item: KnowledgeChunkSource,
  policy: KnowledgeChunkerPolicy = DEFAULT_KNOWLEDGE_CHUNKER_POLICY,
): KnowledgeChunkingResult {
  const title = item.title.trim();
  const maxChars = Math.max(
    1,
    Math.min(policy.maxChars, Math.max(1, policy.maxTokens) * 4),
  );
  const maxChunks = Math.max(1, policy.maxChunks);
  const prefix = buildTitlePrefix(title, policy.includeTitleInChunk, maxChars);
  const bodyMax = Math.max(1, maxChars - prefix.length);
  const units = buildUnits(item, bodyMax);
  const chunks: KnowledgeChunkDraft[] = [];
  const warnings: string[] = [];
  let current: ContentUnit[] = [];
  let currentLength = 0;
  let previousBody = '';
  let previousSection = 'Nội dung';
  let truncated = false;

  const flush = () => {
    if (current.length === 0) return;
    const body = current.map((unit) => unit.text).join(' ');
    const sections = [...new Set(current.map((unit) => unit.section))];
    const text = `${prefix}${body}`;
    const metadata: KnowledgeChunkDraft['metadata'] = {
      chunkIndex: chunks.length,
      title,
      charCount: text.length,
      chunkerVersion: policy.version,
      ...(sections.length === 1
        ? { section: sections[0] }
        : { sections: sections.length > 0 ? sections : undefined }),
    };
    chunks.push({ text, metadata });
    previousBody = body;
    previousSection = current.at(-1)?.section ?? 'Nội dung';
    current = [];
    currentLength = 0;
  };

  const overlapLimit = Math.min(
    Math.max(0, policy.overlapChars),
    Math.max(0, bodyMax - 1),
  );

  for (const unit of units) {
    if (current.length === 0) {
      current.push(unit);
      currentLength = unit.text.length;
      continue;
    }
    if (currentLength + 1 + unit.text.length <= bodyMax) {
      current.push(unit);
      currentLength += 1 + unit.text.length;
      continue;
    }
    flush();
    if (chunks.length >= maxChunks) {
      truncated = true;
      warnings.push('TOO_MANY_CHUNKS');
      break;
    }
    const tail =
      overlapLimit > 0 ? overlapTail(previousBody, overlapLimit) : '';
    if (tail && tail.length + 1 + unit.text.length <= bodyMax) {
      current.push({ text: tail, section: previousSection });
      currentLength = tail.length;
      current.push(unit);
      currentLength += 1 + unit.text.length;
    } else {
      current.push(unit);
      currentLength = unit.text.length;
    }
  }

  if (current.length > 0) {
    if (chunks.length >= maxChunks) {
      truncated = true;
      warnings.push('TOO_MANY_CHUNKS');
    } else {
      flush();
    }
  }
  return { chunks, warnings: [...new Set(warnings)], truncated };
}

export function buildKnowledgeChunks(
  item: KnowledgeChunkSource,
  policy: KnowledgeChunkerPolicy = DEFAULT_KNOWLEDGE_CHUNKER_POLICY,
): KnowledgeChunkDraft[] {
  return chunkKnowledgeItem(item, policy).chunks;
}
