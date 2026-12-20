import { describe, expect, it } from 'vitest';
import { parseAiRoutingConfig } from '../../infrastructure/config/ai-routing.schema.js';

describe('aiRoutingConfigSchema', () => {
  it('accepts provider capabilities and routes dynamically', () => {
    const config = parseAiRoutingConfig({
      providers: [
        {
          id: 'deepseek-main',
          kind: 'openai-compatible',
          model: 'deepseek-flash',
          capabilities: ['llm.answer', 'vision.analyze'],
        },
        {
          id: 'voyage-embed',
          kind: 'voyage',
          model: 'voyage-4',
          capabilities: ['embedding.document', 'embedding.query'],
          embedding: { dimension: 1024, normalized: true },
        },
      ],
      routes: {
        'assistant.answer': { primary: 'deepseek-main' },
        'rag.embed.documents': { primary: 'voyage-embed', fallback: [] },
        'rag.embed.queries': { primary: 'voyage-embed', fallback: [] },
      },
    });

    expect(config.routes['assistant.answer']?.primary).toBe('deepseek-main');
    expect(config.routes['rag.embed.queries']?.primary).toBe('voyage-embed');
  });

  it('rejects embedding provider without both rag embedding routes', () => {
    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'voyage-embed',
            kind: 'voyage',
            model: 'voyage-3',
            capabilities: ['embedding.document', 'embedding.query'],
            embedding: { dimension: 1024 },
          },
        ],
        routes: {
          'rag.embed.queries': { primary: 'voyage-embed' },
        },
      }),
    ).toThrow(/rag\.embed\.documents/);
  });

  it('rejects a route to a provider without matching capability', () => {
    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'embedding-only',
            kind: 'voyage',
            model: 'voyage-4',
            capabilities: ['embedding.document'],
            embedding: { dimension: 1024 },
          },
        ],
        routes: {
          'assistant.answer': { primary: 'embedding-only' },
        },
      }),
    ).toThrow(/capability/);
  });
});
