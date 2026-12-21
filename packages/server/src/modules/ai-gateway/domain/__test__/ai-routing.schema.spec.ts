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
          embedding: {
            dimension: 1024,
            normalized: true,
            inputTypeAware: true,
          },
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

  it('accepts the DeepSeek provider kind with vision and speech capabilities', () => {
    const config = parseAiRoutingConfig({
      providers: [
        {
          id: 'deepseek-main',
          kind: 'deepseek',
          model: 'deepseek-flash',
          visionModel: 'deepseek-flash',
          asrModel: 'deepseek-asr',
          ttsModel: 'deepseek-tts',
          capabilities: [
            'llm.answer',
            'intent.extract',
            'vision.analyze',
            'asr.transcribe',
            'tts.synthesize',
          ],
        },
      ],
      routes: {
        'assistant.answer': { primary: 'deepseek-main' },
        'diagnosis.vision': { primary: 'deepseek-main' },
        'capture.intent': { primary: 'deepseek-main' },
        'speech.asr': { primary: 'deepseek-main' },
        'speech.tts': { primary: 'deepseek-main' },
      },
    });

    expect(config.providers[0]?.kind).toBe('deepseek');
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
            embedding: { dimension: 1024, inputTypeAware: true },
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
            embedding: { dimension: 1024, inputTypeAware: true },
          },
        ],
        routes: {
          'assistant.answer': { primary: 'embedding-only' },
        },
      }),
    ).toThrow(/capability/);
  });

  it('rejects embedding provider without inputTypeAware or dimension=1024', () => {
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
          'rag.embed.documents': { primary: 'voyage-embed' },
          'rag.embed.queries': { primary: 'voyage-embed' },
        },
      }),
    ).toThrow(/inputTypeAware/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'voyage-embed',
            kind: 'voyage',
            model: 'voyage-3',
            capabilities: ['embedding.document', 'embedding.query'],
            embedding: { dimension: 768, inputTypeAware: true },
          },
        ],
        routes: {
          'rag.embed.documents': { primary: 'voyage-embed' },
          'rag.embed.queries': { primary: 'voyage-embed' },
        },
      }),
    ).toThrow(/1024/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'vllm-embed',
            kind: 'openai-compatible',
            model: 'bge-m3',
            capabilities: ['embedding.document', 'embedding.query'],
            embedding: { dimension: 1024, inputTypeAware: true },
          },
        ],
        routes: {
          'rag.embed.documents': { primary: 'vllm-embed' },
          'rag.embed.queries': { primary: 'vllm-embed' },
        },
      }),
    ).toThrow(/inputTypeAware=false/);
  });
});
