-- Daily work a farmer missed is replaced by the next turn instead of piling up.
ALTER TABLE "CareTask" ADD COLUMN "expiresOn" DATE;

CREATE INDEX "CareTask_expiresOn_status_idx" ON "CareTask"("expiresOn", "status");
