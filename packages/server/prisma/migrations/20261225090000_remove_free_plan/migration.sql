-- Accounts must have an admin-assigned paid plan; there is no free plan anymore.
-- Delete the legacy FREE plan when nothing references it, otherwise retire it.
DELETE FROM "Plan"
WHERE "code" = 'FREE'
  AND NOT EXISTS (
    SELECT 1 FROM "Subscription" s WHERE s."planId" = "Plan"."id"
  );

UPDATE "Plan"
SET "status" = 'RETIRED', "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'FREE' AND "status" <> 'RETIRED';
