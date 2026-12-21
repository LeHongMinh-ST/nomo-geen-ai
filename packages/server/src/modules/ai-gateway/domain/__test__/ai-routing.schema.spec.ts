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

  it('accepts kind onnx config and route diagnosis.vision with cloud fallback', () => {
    const config = parseAiRoutingConfig({
      providers: [
        {
          id: 'onnx-vision',
          kind: 'onnx',
          model: 'onnx-effnet-v1',
          modelPathEnv: 'ONNX_MODEL_PATH',
          labelsPathEnv: 'ONNX_LABELS_PATH',
          modelChecksumSha256: 'a'.repeat(64),
          capabilities: ['vision.analyze'],
          thresholds: { high: 0.8, medium: 0.4 },
          preprocessVersion: 'onnx-vision.v1',
          outputType: 'logits',
          inputSize: 320,
          maxConcurrency: 2,
          maxQueueSize: 8,
        },
        {
          id: 'cloud-vision',
          kind: 'openai-compatible',
          baseUrlEnv: 'AI_VISION_BASE_URL',
          apiKeyEnv: 'AI_VISION_API_KEY',
          model: 'gpt-4o-mini',
          visionModel: 'gpt-4o-mini',
          capabilities: ['vision.analyze'],
        },
      ],
      routes: {
        'diagnosis.vision': {
          primary: 'onnx-vision',
          fallback: ['cloud-vision'],
        },
      },
    });

    expect(config.providers[0]).toMatchObject({
      kind: 'onnx',
      modelPathEnv: 'ONNX_MODEL_PATH',
      labelsPathEnv: 'ONNX_LABELS_PATH',
      modelChecksumSha256: 'a'.repeat(64),
      thresholds: { high: 0.8, medium: 0.4 },
      preprocessVersion: 'onnx-vision.v1',
      outputType: 'logits',
      inputSize: 320,
      maxConcurrency: 2,
      maxQueueSize: 8,
    });
    expect(config.routes['diagnosis.vision']).toMatchObject({
      primary: 'onnx-vision',
      fallback: ['cloud-vision'],
    });
  });

  it('rejects onnx provider missing modelPathEnv/labelsPathEnv or vision.analyze', () => {
    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'onnx-vision',
            kind: 'onnx',
            model: 'onnx-effnet-v1',
            labelsPathEnv: 'ONNX_LABELS_PATH',
            modelChecksumSha256: 'a'.repeat(64),
            capabilities: ['vision.analyze'],
          },
        ],
        routes: {},
      }),
    ).toThrow(/modelPathEnv/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'onnx-vision',
            kind: 'onnx',
            model: 'onnx-effnet-v1',
            modelPathEnv: 'ONNX_MODEL_PATH',
            modelChecksumSha256: 'a'.repeat(64),
            capabilities: ['vision.analyze'],
          },
        ],
        routes: {},
      }),
    ).toThrow(/labelsPathEnv/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'onnx-vision',
            kind: 'onnx',
            model: 'onnx-effnet-v1',
            modelPathEnv: 'ONNX_MODEL_PATH',
            labelsPathEnv: 'ONNX_LABELS_PATH',
            modelChecksumSha256: 'a'.repeat(64),
            capabilities: ['llm.answer'],
          },
        ],
        routes: {},
      }),
    ).toThrow(/vision\.analyze/);
  });

  it('validates onnx thresholds/inputSize/maxConcurrency and rejects onnx fields elsewhere', () => {
    const base = {
      id: 'onnx-vision',
      kind: 'onnx',
      model: 'onnx-effnet-v1',
      modelPathEnv: 'ONNX_MODEL_PATH',
      labelsPathEnv: 'ONNX_LABELS_PATH',
      modelChecksumSha256: 'a'.repeat(64),
      capabilities: ['vision.analyze'],
    };

    expect(() =>
      parseAiRoutingConfig({
        providers: [{ ...base, thresholds: { high: 0.4, medium: 0.6 } }],
        routes: {},
      }),
    ).toThrow(/high phải lớn hơn medium/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [{ ...base, inputSize: 16 }],
        routes: {},
      }),
    ).toThrow(/inputSize|Too small/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [{ ...base, maxConcurrency: 0 }],
        routes: {},
      }),
    ).toThrow(/maxConcurrency|Too small/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'cloud-vision',
            kind: 'openai-compatible',
            model: 'gpt-4o-mini',
            modelPathEnv: 'ONNX_MODEL_PATH',
            capabilities: ['vision.analyze'],
          },
        ],
        routes: {},
      }),
    ).toThrow(/không dùng cấu hình ONNX modelPathEnv/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [{ ...base, maxQueueSize: -1 }],
        routes: {},
      }),
    ).toThrow(/maxQueueSize|Too small/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [{ ...base, outputType: 'sigmoid' }],
        routes: {},
      }),
    ).toThrow(/outputType|Invalid option/);
  });

  it('rejects unsupported preprocessVersion and validates modelChecksumSha256', () => {
    const base = {
      id: 'onnx-vision',
      kind: 'onnx',
      model: 'onnx-effnet-v1',
      modelPathEnv: 'ONNX_MODEL_PATH',
      labelsPathEnv: 'ONNX_LABELS_PATH',
      modelChecksumSha256: 'a'.repeat(64),
      capabilities: ['vision.analyze'],
    };

    expect(() =>
      parseAiRoutingConfig({
        providers: [{ ...base, preprocessVersion: 'onnx-vision.v2' }],
        routes: {},
      }),
    ).toThrow(/preprocessVersion|onnx-vision\.v1/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'onnx-vision',
            kind: 'onnx',
            model: 'onnx-effnet-v1',
            modelPathEnv: 'ONNX_MODEL_PATH',
            labelsPathEnv: 'ONNX_LABELS_PATH',
            capabilities: ['vision.analyze'],
          },
        ],
        routes: {},
      }),
    ).toThrow(/modelChecksumSha256/);

    expect(() =>
      parseAiRoutingConfig({
        providers: [{ ...base, modelChecksumSha256: 'abc' }],
        routes: {},
      }),
    ).toThrow(/modelChecksumSha256/);
  });

  it('rejects local fallback for diagnosis.vision when primary is onnx', () => {
    expect(() =>
      parseAiRoutingConfig({
        providers: [
          {
            id: 'onnx-vision',
            kind: 'onnx',
            model: 'onnx-effnet-v1',
            modelPathEnv: 'ONNX_MODEL_PATH',
            labelsPathEnv: 'ONNX_LABELS_PATH',
            modelChecksumSha256: 'a'.repeat(64),
            capabilities: ['vision.analyze'],
          },
          {
            id: 'local-dev',
            kind: 'local',
            model: 'local-vision-v1',
            capabilities: ['vision.analyze'],
          },
        ],
        routes: {
          'diagnosis.vision': {
            primary: 'onnx-vision',
            fallback: ['local-dev'],
          },
        },
      }),
    ).toThrow(/fallback sang provider local/);
  });
});
