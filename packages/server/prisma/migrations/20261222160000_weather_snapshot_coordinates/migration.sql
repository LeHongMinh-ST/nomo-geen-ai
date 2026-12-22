-- Store rounded 2-decimal coordinates for weather requested at device location.
ALTER TABLE "WeatherSnapshot"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION;

CREATE INDEX "WeatherSnapshot_latitude_longitude_validUntil_idx"
  ON "WeatherSnapshot"("latitude", "longitude", "validUntil");
