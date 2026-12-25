import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { configureApp } from '../../../../shared/config/configure-app.js';
import { badRequest } from '../../../../shared/errors/domain-error.js';
import { AssistantService } from '../../application/assistant.service.js';
import { AssistantController } from '../assistant.controller.js';

describe('AssistantController contract', () => {
  it('exposes POST /api/v1/assistant/messages, validates request and documents response', async () => {
    const sendMessage = vi.fn().mockResolvedValue({
      kind: 'ANSWER',
      conversationId: 'conv-1',
      messageId: 'msg-1',
      answerId: 'ans-1',
      answer: {
        text: 'Theo tri thức đã duyệt.',
        citations: [],
        answerKind: 'GROUNDED',
        modelVersion: 'secret-model',
        promptVersion: 'secret-prompt.v1',
      },
      policyVersion: 'assistant.mvp1.1',
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [AssistantController],
      providers: [{ provide: AssistantService, useValue: { sendMessage } }],
    }).compile();
    const app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app);
    const fastify = app.getHttpAdapter().getInstance();
    fastify.addHook(
      'onRequest',
      (request: { user?: unknown }, _reply: unknown, done: () => void) => {
        request.user = {
          accountId: 'acc-1',
          householdId: 'hh-1',
          role: 'USER',
          sessionId: 'sess-1',
        };
        done();
      },
    );
    await app.init();
    await fastify.ready();

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/assistant/messages',
      payload: {
        text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
        clientMessageId: 'msg-1',
        modality: 'TEXT',
        screenContext: { screen: 'home' },
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body) as {
      kind: string;
      conversationId: string;
      answer: { answerKind: string };
    };
    expect(body).toMatchObject({
      kind: 'ANSWER',
      conversationId: 'conv-1',
      answer: { answerKind: 'GROUNDED' },
    });
    const streamed = await app.inject({
      method: 'POST',
      url: '/api/v1/assistant/messages',
      headers: { accept: 'text/event-stream' },
      payload: { text: 'Sâu tơ trên cải ngọt xử lý thế nào?' },
    });
    expect(streamed.body).toContain('"type":"done"');
    for (const sent of [response.body, streamed.body]) {
      expect(sent).not.toMatch(/secret-|modelVersion|promptVersion/);
    }
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ householdId: 'hh-1' }),
      expect.objectContaining({
        text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
        clientMessageId: 'msg-1',
        modality: 'TEXT',
        screenContext: { screen: 'home' },
      }),
    );

    const stream = async () =>
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/assistant/messages',
          headers: { accept: 'text/event-stream' },
          payload: { text: 'Sâu tơ xử lý thế nào?' },
        })
      ).body
        .split('\n\n')
        .filter(Boolean)
        .map((event) => JSON.parse(event.replace(/^data: /, '')));
    sendMessage.mockImplementationOnce(async (_actor, _body, onPartial) => {
      onPartial('Bắt sâu bằng tay.');
      return { kind: 'ANSWER', conversationId: 'conv-1' };
    });
    expect(await stream()).toEqual([
      { type: 'partial', text: 'Bắt sâu bằng tay.' },
      {
        type: 'done',
        response: { kind: 'ANSWER', conversationId: 'conv-1' },
      },
    ]);
    sendMessage.mockRejectedValueOnce(
      badRequest('CONVERSATION_CLOSED', 'Cuộc trò chuyện đã đóng.'),
    );
    expect(await stream()).toMatchObject([
      {
        type: 'error',
        error: { statusCode: 400, code: 'CONVERSATION_CLOSED' },
      },
    ]);

    const invalidModality = await app.inject({
      method: 'POST',
      url: '/api/v1/assistant/messages',
      payload: { text: 'hi', modality: 'PHOTO' },
    });
    expect(invalidModality.statusCode).toBe(400);

    const choiceResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/assistant/messages',
      payload: {
        text: 'Hỏi thông tin',
        modality: 'CHIP',
        choice: { value: 'ask_question', label: 'Hỏi thông tin' },
      },
    });
    expect(choiceResponse.statusCode).toBe(200);
    expect(sendMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ householdId: 'hh-1' }),
      expect.objectContaining({
        modality: 'CHIP',
        choice: { value: 'ask_question', label: 'Hỏi thông tin' },
      }),
    );

    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('test').build(),
    );
    const operation = document.paths['/api/v1/assistant/messages']?.post;
    expect(operation).toBeTruthy();
    const responseSchema = JSON.stringify(
      operation?.responses?.['200']?.content?.['application/json']?.schema,
    );
    expect(responseSchema).toContain('AssistantMessageResponseDto');
    const schemas = document.components?.schemas as
      | Record<string, { properties?: Record<string, unknown> }>
      | undefined;
    const responseProps = schemas?.AssistantMessageResponseDto?.properties;
    expect(responseProps?.kind).toBeTruthy();
    expect(responseProps?.conversationId).toBeTruthy();
    expect(responseProps?.answer).toBeTruthy();
    expect(responseProps?.clarification).toBeTruthy();
    expect(responseProps?.captureSessionId).toBeTruthy();
    expect(responseProps?.draftVersion).toBeTruthy();
    expect(responseProps?.blockedReason).toBeTruthy();
    expect(responseProps?.policyVersion).toBeTruthy();
    expect(schemas?.SendAssistantMessageDto?.properties).toBeTruthy();
    await app.close();
  });
});
