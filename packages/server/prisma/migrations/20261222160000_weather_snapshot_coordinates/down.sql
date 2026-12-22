DROP INDEX IF EXISTS "WeatherSnapshot_latitude_longitude_validUntil_idx";

ALTER TABLE "WeatherSnapshot"
  DROP COLUMN IF EXISTS "latitude",
  DROP COLUMN IF EXISTS "longitude";
