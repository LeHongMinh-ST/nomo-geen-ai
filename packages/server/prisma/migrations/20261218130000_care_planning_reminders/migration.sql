-- CarePlanning + care reminders (issue #26)
-- Depends on issue #24 (farm profile) migration 20261218090000_farm_profile_memory.
-- Ordered after issue #25 migration 20261218120000_assistant_client_message_id.

-- Enum extensions
ALTER TYPE "NotificationCategory" ADD VALUE 'CARE_REMINDER';
ALTER TYPE "NotificationCategory" ADD VALUE 'SAFETY_ALERT';
ALTER TYPE "CaptureEntityType" ADD VALUE 'CARE_PLAN';

-- Enums
CREATE TYPE "CareTemplateStatus" AS ENUM ('DRAFT', 'REVIEW', 'APPROVED', 'RETIRED');
CREATE TYPE "CarePlanStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'SUPERSEDED', 'CANCELLED');
CREATE TYPE "CareTaskStatus" AS ENUM ('PENDING', 'DONE', 'SKIPPED', 'OVERDUE', 'CANCELLED');

-- Knowledge: approved, versioned care templates
CREATE TABLE "CareTemplate" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "status" "CareTemplateStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "scope" JSONB NOT NULL DEFAULT '{}',
    "stages" JSONB NOT NULL DEFAULT '[]',
    "approvedBy" UUID,
    "approvedAt" TIMESTAMP(3),
    "retiredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CareTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CareTemplate_code_key" ON "CareTemplate"("code");
CREATE INDEX "CareTemplate_status_version_idx" ON "CareTemplate"("status", "version");

-- CarePlanning: plan + tasks (no DRAFT plan; drafts live in Capture)
CREATE TABLE "CarePlan" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "unitId" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "templateVersion" INTEGER NOT NULL,
    "status" "CarePlanStatus" NOT NULL DEFAULT 'ACTIVE',
    "startDate" DATE NOT NULL,
    "contextSnapshot" JSONB NOT NULL DEFAULT '{}',
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CarePlan_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CarePlan_householdId_status_idx" ON "CarePlan"("householdId", "status");
CREATE INDEX "CarePlan_unitId_status_idx" ON "CarePlan"("unitId", "status");
CREATE INDEX "CarePlan_templateId_templateVersion_idx" ON "CarePlan"("templateId", "templateVersion");
-- At most one ACTIVE plan per production unit.
CREATE UNIQUE INDEX "CarePlan_unitId_active_key" ON "CarePlan"("unitId") WHERE "status" = 'ACTIVE';

CREATE TABLE "CareTask" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "unitId" UUID NOT NULL,
    "title" VARCHAR(240) NOT NULL,
    "taskType" VARCHAR(40) NOT NULL,
    "instructions" TEXT,
    "dueDate" DATE NOT NULL,
    "dueTime" VARCHAR(5),
    "status" "CareTaskStatus" NOT NULL DEFAULT 'PENDING',
    "safetyRequired" BOOLEAN NOT NULL DEFAULT false,
    "completedEventId" UUID,
    "completedAt" TIMESTAMP(3),
    "skippedReason" VARCHAR(500),
    "idempotencyKey" VARCHAR(160),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CareTask_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CareTask_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CarePlan"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CareTask_idempotencyKey_key" ON "CareTask"("idempotencyKey");
CREATE INDEX "CareTask_planId_status_dueDate_idx" ON "CareTask"("planId", "status", "dueDate");
CREATE INDEX "CareTask_unitId_status_dueDate_idx" ON "CareTask"("unitId", "status", "dueDate");
CREATE INDEX "CareTask_dueDate_status_idx" ON "CareTask"("dueDate", "status");

-- Seed the two approved MVP templates (rau cải, rau muống). Idempotent.
INSERT INTO "CareTemplate" ("id", "code", "name", "status", "version", "scope", "stages", "approvedAt", "updatedAt")
VALUES
(
    '01900000-0000-7000-8000-000000000501',
    'care.rau-cai.v1',
    'Rau cải',
    'APPROVED',
    1,
    $scope${
      "speciesIds": ["CROP_CABBAGE_SWEET", "CROP_GENERIC_LEAFY"],
      "speciesLabels": ["cải ngọt", "cải xanh", "cải thìa", "rau cải"],
      "regionCodes": [],
      "seasons": []
    }$scope$::jsonb,
    $stages$[
      {
        "name": "Gieo trồng",
        "tasks": [
          {"taskType": "planting", "offsetDays": 0, "title": "Gieo hạt / trồng cây con", "instructions": "Kiểm tra đất ẩm, gieo hoặc trồng đúng mật độ.", "safetyRequired": false},
          {"taskType": "watering", "offsetDays": 0, "dueTime": "07:00", "title": "Tưới nước lần đầu", "instructions": "Tưới nhẹ để cây bén rễ.", "safetyRequired": false},
          {"taskType": "check", "offsetDays": 1, "dueTime": "07:00", "title": "Kiểm tra cây sau trồng", "instructions": "Quan sát lá non và cây héo để trồng dặm.", "safetyRequired": false},
          {"taskType": "watering", "offsetDays": 1, "dueTime": "07:00", "title": "Tưới nước buổi sáng", "instructions": "Tưới đều mặt luống.", "safetyRequired": false}
        ]
      },
      {
        "name": "Chăm sóc",
        "tasks": [
          {"taskType": "watering", "offsetDays": 3, "dueTime": "07:00", "title": "Tưới nước", "instructions": "Kiểm tra độ ẩm trước khi tưới.", "safetyRequired": false},
          {"taskType": "check", "offsetDays": 3, "dueTime": "07:00", "title": "Kiểm tra sâu bệnh", "instructions": "Ghi nhận sâu bệnh nếu có, ưu tiên bắt thủ công.", "safetyRequired": false},
          {"taskType": "fertilize", "offsetDays": 7, "dueTime": "06:30", "title": "Bón phân đợt 1", "instructions": "Chỉ thực hiện qua luồng an toàn; ghi nhận vật tư và thời gian cách ly.", "safetyRequired": true},
          {"taskType": "spray", "offsetDays": 14, "dueTime": "06:30", "title": "Phun phòng sâu bệnh", "instructions": "Cần đánh giá an toàn trước khi phun; không ghi chung luồng chăm sóc thường.", "safetyRequired": true},
          {"taskType": "check", "offsetDays": 21, "dueTime": "07:00", "title": "Kiểm tra trước thu hoạch", "instructions": "Kiểm tra lá, sâu bệnh và thời gian cách ly nếu đã dùng sản phẩm.", "safetyRequired": false},
          {"taskType": "harvest", "offsetDays": 30, "dueTime": "06:30", "title": "Thu hoạch rau cải", "instructions": "Cần xác nhận an toàn trước khi thu hoạch và sử dụng.", "safetyRequired": true}
        ]
      }
    ]$stages$::jsonb,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
),
(
    '01900000-0000-7000-8000-000000000502',
    'care.rau-muong.v1',
    'Rau muống',
    'APPROVED',
    1,
    $scope${
      "speciesIds": ["CROP_WATER_SPINACH"],
      "speciesLabels": ["rau muống", "rau muống nước"],
      "regionCodes": [],
      "seasons": []
    }$scope$::jsonb,
    $stages$[
      {
        "name": "Gieo trồng",
        "tasks": [
          {"taskType": "planting", "offsetDays": 0, "title": "Gieo hạt / trồng hom rau muống", "instructions": "Giữ mặt luống ẩm, gieo hoặc trồng hom cách đều.", "safetyRequired": false},
          {"taskType": "watering", "offsetDays": 0, "dueTime": "07:00", "title": "Tưới nước lần đầu", "instructions": "Tưới đẫm mặt luống cho hom bén rễ.", "safetyRequired": false},
          {"taskType": "check", "offsetDays": 1, "dueTime": "07:00", "title": "Kiểm tra độ ẩm luống", "instructions": "Bổ sung hom héo và giữ ẩm đều.", "safetyRequired": false}
        ]
      },
      {
        "name": "Chăm sóc",
        "tasks": [
          {"taskType": "watering", "offsetDays": 3, "dueTime": "07:00", "title": "Tưới nước", "instructions": "Tưới đều, tránh để luống úng.", "safetyRequired": false},
          {"taskType": "check", "offsetDays": 5, "dueTime": "07:00", "title": "Kiểm tra sâu bệnh", "instructions": "Kiểm tra mặt dưới lá và ngọn non.", "safetyRequired": false},
          {"taskType": "fertilize", "offsetDays": 7, "dueTime": "06:30", "title": "Bón phân đợt 1", "instructions": "Chỉ thực hiện qua luồng an toàn; ghi nhận vật tư và thời gian cách ly.", "safetyRequired": true},
          {"taskType": "watering", "offsetDays": 10, "dueTime": "07:00", "title": "Tưới nước giữ ẩm", "instructions": "Duy trì độ ẩm mặt luống.", "safetyRequired": false},
          {"taskType": "spray", "offsetDays": 14, "dueTime": "06:30", "title": "Phun phòng sâu bệnh", "instructions": "Cần đánh giá an toàn trước khi phun; không ghi chung luồng chăm sóc thường.", "safetyRequired": true},
          {"taskType": "check", "offsetDays": 17, "dueTime": "07:00", "title": "Kiểm tra trước thu hoạch", "instructions": "Kiểm tra thời gian cách ly nếu đã dùng sản phẩm bảo vệ thực vật.", "safetyRequired": false},
          {"taskType": "harvest", "offsetDays": 21, "dueTime": "06:30", "title": "Thu hoạch rau muống", "instructions": "Cần xác nhận an toàn trước khi thu hoạch và sử dụng.", "safetyRequired": true}
        ]
      }
    ]$stages$::jsonb,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
)
ON CONFLICT DO NOTHING;
