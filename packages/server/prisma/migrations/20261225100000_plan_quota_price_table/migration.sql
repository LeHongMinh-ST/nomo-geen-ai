-- Match the published price table: 29.000đ = 20 questions / 30 scans,
-- 49.000đ = 60 questions / 100 scans. Limits an admin already changed are kept.
UPDATE "Plan"
SET "questionLimit" = 20, "scanLimit" = 30, "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'CO-BAN' AND "questionLimit" = 70 AND "scanLimit" = 50;

UPDATE "Plan"
SET "questionLimit" = 60, "scanLimit" = 100, "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'NANG-CAO' AND "questionLimit" = 130 AND "scanLimit" = 80;
