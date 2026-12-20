-- AlterTable
ALTER TABLE "KnowledgeItem" ADD COLUMN "externalId" VARCHAR(120);

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeItem_externalId_key" ON "KnowledgeItem"("externalId");
