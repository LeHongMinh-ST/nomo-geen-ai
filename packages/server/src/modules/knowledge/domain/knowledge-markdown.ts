export interface KnowledgeMarkdownBlock {
  type: 'heading' | 'paragraph';
  text: string;
}

export interface KnowledgeMarkdownItem {
  externalId?: string;
  kind: string;
  title: string;
  summary: string;
  content: KnowledgeMarkdownBlock[];
  scope: unknown;
  sources: unknown;
  validFrom?: string;
  validTo?: string;
}

function splitFrontmatter(content: string): {
  frontmatter: string;
  body: string;
} {
  const normalized = content.replace(/^\uFEFF/, '');
  const opening = /^---[ \t]*\r?\n/.exec(normalized);
  if (!opening) return { frontmatter: '', body: normalized.trim() };
  const rest = normalized.slice(opening[0].length);
  const closing = /^---[ \t]*(?:\r?\n|$)/m.exec(rest);
  if (!closing || closing.index === undefined) {
    return { frontmatter: '', body: normalized.trim() };
  }
  return {
    frontmatter: rest.slice(0, closing.index),
    body: rest.slice(closing.index + closing[0].length).trim(),
  };
}

function stripTrailingCommasOutsideStrings(raw: string): string {
  let output = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index] as string;
    if (inString) {
      output += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      output += char;
      continue;
    }
    if (char === ',') {
      let nextIndex = index + 1;
      while (nextIndex < raw.length && /\s/.test(raw[nextIndex] as string)) {
        nextIndex += 1;
      }
      const nextChar = raw[nextIndex];
      if (nextChar === '}' || nextChar === ']') continue;
    }
    output += char;
  }
  return output;
}

function parseJsonish(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    // Corpus frontmatter is JSON with trailing commas (JSON5-style).
    const relaxed = stripTrailingCommasOutsideStrings(raw);
    try {
      return JSON.parse(relaxed);
    } catch {
      if (
        raw.length >= 2 &&
        ((raw.startsWith('"') && raw.endsWith('"')) ||
          (raw.startsWith("'") && raw.endsWith("'")))
      ) {
        return raw.slice(1, -1);
      }
      return raw;
    }
  }
}

function parseFrontmatterValue(raw: string): unknown {
  const value = raw.trim();
  if (!value) return '';
  if (
    value.startsWith('{') ||
    value.startsWith('[') ||
    value.startsWith('"') ||
    value.startsWith("'")
  ) {
    return parseJsonish(value);
  }
  return value;
}

function parseFrontmatter(frontmatter: string): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  if (!frontmatter.trim()) return fields;
  const lines = frontmatter.split(/\r?\n/);
  const keyPattern = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:(.*)$/;
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (!line.trim() || line.trimStart().startsWith('#')) {
      index += 1;
      continue;
    }
    const match = keyPattern.exec(line);
    if (!match) {
      index += 1;
      continue;
    }
    const key = match[1] as string;
    let raw = (match[2] ?? '').trim();
    index += 1;
    while (index < lines.length) {
      const next = lines[index] ?? '';
      if (keyPattern.test(next)) break;
      raw += `\n${next}`;
      index += 1;
    }
    fields[key] = parseFrontmatterValue(raw);
  }
  return fields;
}

function parseBodyBlocks(
  body: string,
  initialTitle: string,
  initialSummary: string,
): {
  title: string;
  summary: string;
  content: KnowledgeMarkdownBlock[];
} {
  let title = initialTitle;
  let summary = initialSummary;
  const content: KnowledgeMarkdownBlock[] = [];
  let paragraph: string[] = [];
  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    content.push({ type: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      const text = (heading[2] ?? '').trim();
      if (!text) continue;
      if (!title) title = text;
      else content.push({ type: 'heading', text });
      continue;
    }
    if (!summary) {
      summary = line;
      continue;
    }
    paragraph.push(line);
  }
  flushParagraph();
  return { title, summary, content };
}

/**
 * Parses a knowledge Markdown document with JSON/JSON5-style frontmatter
 * (multiline sources supported) into the raw item shape accepted by the
 * knowledge import service.
 */
export function parseKnowledgeMarkdownDocument(
  content: string,
): KnowledgeMarkdownItem {
  const { frontmatter, body } = splitFrontmatter(content);
  const fields = parseFrontmatter(frontmatter);
  const parsedBody = parseBodyBlocks(
    body,
    typeof fields.title === 'string' ? fields.title.trim() : '',
    typeof fields.summary === 'string' ? fields.summary.trim() : '',
  );
  const item: KnowledgeMarkdownItem = {
    kind: typeof fields.kind === 'string' ? fields.kind : 'GUIDE',
    title: parsedBody.title,
    summary: parsedBody.summary,
    content: parsedBody.content,
    scope: fields.scope ?? { all: true },
    sources: fields.sources ?? [],
  };
  if (typeof fields.externalId === 'string') {
    item.externalId = fields.externalId;
  }
  if (typeof fields.validFrom === 'string') item.validFrom = fields.validFrom;
  if (typeof fields.validTo === 'string') item.validTo = fields.validTo;
  return item;
}
