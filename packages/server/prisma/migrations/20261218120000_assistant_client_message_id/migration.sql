-- AI#25: idempotent assistant turns within one conversation (nullable additive column).
ALTER TABLE "ConversationMessage" ADD COLUMN "clientMessageId" VARCHAR(120);

CREATE UNIQUE INDEX "ConversationMessage_conversationId_clientMessageId_key" ON "ConversationMessage"("conversationId", "clientMessageId");
