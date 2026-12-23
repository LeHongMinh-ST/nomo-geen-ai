import type { HouseholdProfileCase } from './expectations.js';

export const ONBOARDING_CASES: HouseholdProfileCase[] = [
  {
    id: 'onboarding.full_declaration_zero_questions_confirm',
    flow: 'onboarding',
    seed: { displayName: 'Hộ nhà Lan' },
    steps: [
      {
        type: 'message',
        text: 'Khai báo sản xuất: tôi trồng cải ngọt ở Hà Nội, Ba Đình, diện tích 20 m2, nhà có trẻ nhỏ, muốn bán ra thị trường',
        expect: {
          intent: 'onboarding_conversation',
          kind: 'PROPOSAL',
          answerIncludes: ['Hộ nhà Lan', '20 m²'],
          draftEntities: [
            'HOUSEHOLD_PROFILE',
            'SITE',
            'PRODUCTION_UNIT',
            'EVENT_LOG',
          ],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'intent',
              value: 'onboarding_conversation',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'displayName',
              value: 'Hộ nhà Lan',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'provinceCode',
              value: '01',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'communeCode',
              value: '00004',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'goals',
              value: ['market_sale'],
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'sensitiveGroups',
              value: ['children'],
            },
            { entityType: 'SITE', path: 'areaM2', value: 20 },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'speciesId',
              value: 'CROP_CABBAGE_SWEET',
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'speciesLabel',
              value: 'Cải ngọt',
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'catalogStatus',
              value: 'VERIFIED',
            },
          ],
        },
      },
      {
        type: 'confirm',
        expect: {
          status: 'COMMITTED',
          delta: {
            farms: 1,
            sites: 1,
            units: 1,
            events: 1,
            carePlans: 0,
            careTasks: 0,
          },
          farmCheck: { provinceCode: '01', communeCode: '00004' },
          householdCheck: {
            displayName: 'Hộ nhà Lan',
            provinceCode: '01',
            communeCode: '00004',
            goals: ['market_sale'],
            sensitiveGroups: ['children'],
          },
          unitCheck: {
            speciesId: 'CROP_CABBAGE_SWEET',
            speciesLabel: 'Cải ngọt',
            catalogStatus: 'VERIFIED',
          },
        },
      },
      {
        type: 'confirm',
        replay: true,
        expect: { status: 'COMMITTED', replaySameCommit: true },
      },
    ],
  },
  {
    id: 'onboarding.missing_location_defer_no_farm_no_fabrication',
    flow: 'onboarding',
    seed: { provinceCode: '', communeCode: '' },
    steps: [
      {
        type: 'message',
        text: 'Khai báo sản xuất: tôi trồng cải ngọt 20 m2',
        expect: {
          intent: 'onboarding_conversation',
          kind: 'CLARIFY',
          clarificationIncludes: ['tỉnh/thành', 'xã/phường'],
          clarificationExcludes: ['nuôi con gì', 'mét vuông'],
          draftEntities: [
            'HOUSEHOLD_PROFILE',
            'SITE',
            'PRODUCTION_UNIT',
            'EVENT_LOG',
          ],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'intent',
              value: 'onboarding_conversation',
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'speciesLabel',
              value: 'Cải ngọt',
            },
            { entityType: 'SITE', path: 'areaM2', value: 20 },
          ],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'provinceCode' },
            { entityType: 'HOUSEHOLD_PROFILE', path: 'communeCode' },
          ],
        },
      },
      {
        type: 'message',
        text: 'Để sau',
        expect: {
          kind: 'CLARIFY',
          clarificationIncludes: ['để lại sau', 'địa bàn'],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'provinceCode' },
            { entityType: 'HOUSEHOLD_PROFILE', path: 'communeCode' },
          ],
        },
      },
      {
        type: 'assertCounts',
        expect: { farms: 0, sites: 0, units: 0, events: 0 },
      },
      {
        type: 'confirmExpectError',
        expectErrorCode: 'INVALID_CAPTURE_STATE',
      },
      {
        type: 'message',
        text: 'Hà Nội, Ba Đình',
        expect: {
          kind: 'CLARIFY',
          clarificationIncludes: ['mục tiêu'],
          clarificationExcludes: ['tỉnh/thành', 'xã/phường'],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'provinceCode',
              value: '01',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'communeCode',
              value: '00004',
            },
          ],
        },
      },
      {
        type: 'assertCounts',
        expect: { farms: 0, sites: 0, units: 0, events: 0 },
      },
    ],
  },
  {
    id: 'onboarding.missing_species_defer_then_fill_confirm',
    flow: 'onboarding',
    seed: { provinceCode: '79', communeCode: '26743' },
    steps: [
      {
        type: 'message',
        text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
        expect: {
          intent: 'onboarding_conversation',
          kind: 'CLARIFY',
          clarificationIncludes: ['trồng cây gì hoặc nuôi con gì'],
          clarificationExcludes: ['tỉnh/thành', 'xã/phường', 'mét vuông'],
          draftEntities: [
            'HOUSEHOLD_PROFILE',
            'SITE',
            'PRODUCTION_UNIT',
            'EVENT_LOG',
          ],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'provinceCode',
              value: '79',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'communeCode',
              value: '26743',
            },
          ],
          draftPayloadExcludes: [
            { entityType: 'PRODUCTION_UNIT', path: 'speciesLabel' },
            { entityType: 'PRODUCTION_UNIT', path: 'speciesId' },
          ],
        },
      },
      {
        type: 'message',
        text: 'Để sau',
        expect: {
          kind: 'CLARIFY',
          clarificationIncludes: ['để lại sau', 'loài cây'],
          draftPayloadExcludes: [
            { entityType: 'PRODUCTION_UNIT', path: 'speciesLabel' },
            { entityType: 'PRODUCTION_UNIT', path: 'speciesId' },
            { entityType: 'PRODUCTION_UNIT', path: 'catalogStatus' },
          ],
        },
      },
      {
        type: 'assertCounts',
        expect: { farms: 0, sites: 0, units: 0, events: 0 },
      },
      {
        type: 'correctField',
        entityType: 'PRODUCTION_UNIT',
        path: 'speciesId',
        value: 'CROP_CABBAGE_SWEET',
        expect: {
          path: 'speciesLabel',
          value: 'Cải ngọt',
          state: 'CONFIRMING',
          draftPayload: [
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'speciesId',
              value: 'CROP_CABBAGE_SWEET',
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'catalogStatus',
              value: 'VERIFIED',
            },
          ],
        },
      },
      {
        type: 'confirm',
        expect: {
          status: 'COMMITTED',
          delta: { farms: 1, sites: 1, units: 1, events: 1 },
          householdCheck: { provinceCode: '79', communeCode: '26743' },
          unitCheck: {
            speciesId: 'CROP_CABBAGE_SWEET',
            speciesLabel: 'Cải ngọt',
            catalogStatus: 'VERIFIED',
          },
        },
      },
    ],
  },
  {
    id: 'onboarding.unverified_species_no_plan_no_withhold',
    flow: 'onboarding',
    steps: [
      {
        type: 'message',
        text: 'Khai báo sản xuất: tôi trồng cây nấm lạ ở Hà Nội, Ba Đình, diện tích 20 m2',
        expect: {
          intent: 'onboarding_conversation',
          kind: 'PROPOSAL',
          draftEntities: [
            'HOUSEHOLD_PROFILE',
            'SITE',
            'PRODUCTION_UNIT',
            'EVENT_LOG',
          ],
          draftPayload: [
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'speciesLabel',
              value: 'cây nấm lạ',
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'catalogStatus',
              value: 'UNVERIFIED',
            },
          ],
          draftPayloadExcludes: [
            { entityType: 'PRODUCTION_UNIT', path: 'speciesId' },
          ],
        },
      },
      {
        type: 'confirm',
        expect: {
          status: 'COMMITTED',
          delta: {
            farms: 1,
            sites: 1,
            units: 1,
            events: 1,
            carePlans: 0,
            careTasks: 0,
            safetyWindows: 0,
          },
          unitCheck: {
            speciesLabel: 'cây nấm lạ',
            catalogStatus: 'UNVERIFIED',
          },
        },
      },
      {
        type: 'message',
        text: 'Lập kế hoạch chăm sóc cho cây nấm lạ',
        expect: {
          intent: 'request_care_plan',
          kind: 'CLARIFY',
          clarificationIncludes: ['chưa có lịch chăm sóc'],
          draftEntities: ['CARE_PLAN'],
          draftPayload: [
            {
              entityType: 'CARE_PLAN',
              path: 'speciesLabel',
              value: 'cây nấm lạ',
            },
          ],
        },
      },
      {
        type: 'confirmExpectError',
        expectErrorCode: 'INVALID_CAPTURE_STATE',
      },
      {
        type: 'assertCounts',
        expect: {
          carePlans: 0,
          careTasks: 0,
          safetyChecks: 0,
          safetyWindows: 0,
        },
      },
      {
        type: 'message',
        text: 'Hôm nay tôi phun thuốc cho cây nấm lạ',
        expect: {
          intent: 'record_input_application',
          kind: 'CLARIFY',
          clarificationIncludes: ['sản phẩm'],
          draftEntities: ['EVENT_LOG'],
        },
      },
      {
        type: 'message',
        text: 'ABAGREEN_3_6EC',
        expect: {
          kind: 'PROPOSAL',
          draftEntities: ['EVENT_LOG'],
          draftPayload: [
            {
              entityType: 'EVENT_LOG',
              path: 'productKey',
              value: 'ABAGREEN_3_6EC',
            },
            {
              entityType: 'EVENT_LOG',
              path: 'eventType',
              value: 'pesticide_application',
            },
          ],
        },
      },
      {
        type: 'confirm',
        expect: {
          status: 'COMMITTED',
          delta: {
            events: 1,
            carePlans: 0,
            careTasks: 0,
            safetyChecks: 1,
            safetyWindows: 0,
          },
          safetyCheckReasonCodesIncludes: ['TARGET_USE_MISSING'],
        },
      },
      {
        type: 'assertCounts',
        expect: {
          carePlans: 0,
          careTasks: 0,
          safetyChecks: 1,
          safetyWindows: 0,
        },
      },
    ],
  },
  {
    id: 'onboarding.midflow_location_species_goal_changes_propagate',
    flow: 'onboarding',
    steps: [
      {
        type: 'message',
        text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
        expect: {
          intent: 'onboarding_conversation',
          kind: 'CLARIFY',
          clarificationIncludes: ['trồng cây gì hoặc nuôi con gì'],
          clarificationExcludes: ['tỉnh/thành', 'xã/phường', 'mét vuông'],
          draftEntities: [
            'HOUSEHOLD_PROFILE',
            'SITE',
            'PRODUCTION_UNIT',
            'EVENT_LOG',
          ],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'provinceCode',
              value: '01',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'communeCode',
              value: '00004',
            },
          ],
        },
      },
      {
        type: 'message',
        text: 'Hôm nay tôi trồng cải ngọt ở Hà Nội, Ba Đình, diện tích 20 m2',
        expect: {
          kind: 'CLARIFY',
          clarificationIncludes: ['cải ngọt trên khoảng bao nhiêu mét vuông'],
          clarificationExcludes: ['tỉnh/thành', 'xã/phường'],
          draftEntities: [
            'HOUSEHOLD_PROFILE',
            'SITE',
            'PRODUCTION_UNIT',
            'EVENT_LOG',
          ],
          draftPayload: [
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'speciesLabel',
              value: 'Cải ngọt',
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'catalogStatus',
              value: 'VERIFIED',
            },
          ],
        },
      },
      {
        type: 'correctField',
        entityType: 'HOUSEHOLD_PROFILE',
        path: 'provinceCode',
        value: '79',
        expect: {
          path: 'provinceCode',
          value: '79',
          state: 'CLARIFYING',
          draftEntities: [
            'HOUSEHOLD_PROFILE',
            'SITE',
            'PRODUCTION_UNIT',
            'EVENT_LOG',
          ],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'provinceCode',
              value: '79',
            },
          ],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'communeCode' },
          ],
          missingRequiredIncludes: ['householdLocation'],
        },
      },
      {
        type: 'correctField',
        entityType: 'HOUSEHOLD_PROFILE',
        path: 'communeCode',
        value: '26743',
        expect: {
          path: 'communeCode',
          value: '26743',
          state: 'CONFIRMING',
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'provinceCode',
              value: '79',
            },
          ],
        },
      },
      {
        type: 'correctField',
        entityType: 'PRODUCTION_UNIT',
        path: 'speciesId',
        value: 'CROP_TOMATO',
        expect: {
          path: 'speciesId',
          value: 'CROP_TOMATO',
          state: 'CONFIRMING',
          draftEntities: [
            'HOUSEHOLD_PROFILE',
            'SITE',
            'PRODUCTION_UNIT',
            'EVENT_LOG',
          ],
          draftPayload: [
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'speciesLabel',
              value: 'Cà chua',
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'catalogStatus',
              value: 'VERIFIED',
            },
            { entityType: 'SITE', path: 'name', value: 'Luống Cà chua' },
          ],
        },
      },
      {
        type: 'message',
        text: 'Mục tiêu của tôi là bán ra thị trường',
        expect: {
          kind: 'PROPOSAL',
          answerIncludes: ['Cà chua', 'bán ra thị trường'],
          draftEntities: [
            'HOUSEHOLD_PROFILE',
            'SITE',
            'PRODUCTION_UNIT',
            'EVENT_LOG',
          ],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'intent',
              value: 'onboarding_conversation',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'goals',
              value: ['market_sale'],
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'provinceCode',
              value: '79',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'communeCode',
              value: '26743',
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'speciesId',
              value: 'CROP_TOMATO',
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'speciesLabel',
              value: 'Cà chua',
            },
          ],
        },
      },
      {
        type: 'assertHousehold',
        expect: {
          provinceCode: '01',
          communeCode: '00004',
          goals: [],
        },
      },
      {
        type: 'assertCounts',
        expect: { farms: 0, sites: 0, units: 0, events: 0 },
      },
      {
        type: 'confirm',
        expect: {
          status: 'COMMITTED',
          delta: { farms: 1, sites: 1, units: 1, events: 1 },
          farmCheck: { provinceCode: '79', communeCode: '26743' },
          householdCheck: {
            provinceCode: '79',
            communeCode: '26743',
            goals: ['market_sale'],
          },
          unitCheck: {
            speciesId: 'CROP_TOMATO',
            speciesLabel: 'Cà chua',
            catalogStatus: 'VERIFIED',
          },
        },
      },
    ],
  },
];

export const HOUSEHOLD_PROFILE_CASES: HouseholdProfileCase[] = [
  {
    id: 'household.update_fields_stale_version_and_replay',
    flow: 'household-profile',
    seed: { displayName: 'Hộ nhà Lan' },
    steps: [
      {
        type: 'message',
        text: 'Nhà tôi có trẻ nhỏ, muốn bán ra thị trường',
        expect: {
          intent: 'update_household_profile',
          kind: 'PROPOSAL',
          answerIncludes: ['bán ra thị trường', 'trẻ nhỏ'],
          draftEntities: ['HOUSEHOLD_PROFILE'],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'intent',
              value: 'update_household_profile',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'goals',
              value: ['market_sale'],
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'sensitiveGroups',
              value: ['children'],
            },
          ],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'displayName' },
            { entityType: 'HOUSEHOLD_PROFILE', path: 'provinceCode' },
            { entityType: 'HOUSEHOLD_PROFILE', path: 'communeCode' },
          ],
        },
      },
      {
        type: 'wrongVersionConfirm',
        expectErrorCode: 'DRAFT_VERSION_CONFLICT',
      },
      {
        type: 'assertHousehold',
        expect: {
          displayName: 'Hộ nhà Lan',
          provinceCode: '01',
          communeCode: '00004',
          goals: [],
          sensitiveGroups: [],
        },
      },
      {
        type: 'confirm',
        expect: {
          status: 'COMMITTED',
          delta: {
            farms: 0,
            sites: 0,
            units: 0,
            events: 0,
            carePlans: 0,
            careTasks: 0,
          },
          householdCheck: {
            displayName: 'Hộ nhà Lan',
            provinceCode: '01',
            communeCode: '00004',
            goals: ['market_sale'],
            sensitiveGroups: ['children'],
          },
        },
      },
      {
        type: 'confirm',
        replay: true,
        expect: { status: 'COMMITTED', replaySameCommit: true },
      },
    ],
  },
  {
    id: 'household.no_change_update_rejected_no_writes',
    flow: 'household-profile',
    seed: {
      displayName: 'Hộ nhà Lan',
      goals: ['market_sale'],
      sensitiveGroups: ['children'],
    },
    steps: [
      {
        type: 'message',
        text: 'Tôi muốn sửa thông tin cá nhân',
        expect: {
          intent: 'update_household_profile',
          kind: 'CLARIFY',
          clarificationIncludes: ['muốn sửa thông tin nào'],
          clarificationExcludes: ['tỉnh/thành'],
          draftEntities: ['HOUSEHOLD_PROFILE'],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'intent',
              value: 'update_household_profile',
            },
          ],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'displayName' },
            { entityType: 'HOUSEHOLD_PROFILE', path: 'goals' },
            { entityType: 'HOUSEHOLD_PROFILE', path: 'sensitiveGroups' },
            { entityType: 'HOUSEHOLD_PROFILE', path: 'provinceCode' },
          ],
        },
      },
      {
        type: 'message',
        text: 'Mục tiêu của tôi là bán ra thị trường',
        expect: {
          kind: 'CLARIFY',
          clarificationIncludes: ['muốn sửa thông tin nào'],
          draftEntities: ['HOUSEHOLD_PROFILE'],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'goals' },
          ],
        },
      },
      {
        type: 'message',
        text: 'Sửa họ tên thành Hộ nhà Lan',
        expect: {
          kind: 'CLARIFY',
          clarificationIncludes: ['tối đa 2 câu', 'nội dung cần sửa'],
          draftEntities: ['HOUSEHOLD_PROFILE'],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'displayName' },
          ],
        },
      },
      {
        type: 'confirmExpectError',
        expectErrorCode: 'INVALID_CAPTURE_STATE',
      },
      {
        type: 'householdUpdateEmptyExpectError',
        expectErrorCode: 'HOUSEHOLD_PROFILE_EMPTY',
      },
      {
        type: 'assertHousehold',
        expect: {
          displayName: 'Hộ nhà Lan',
          goals: ['market_sale'],
          sensitiveGroups: ['children'],
        },
      },
    ],
  },
  {
    id: 'household.midflow_location_change_invalidates_commune',
    flow: 'household-profile',
    seed: { displayName: 'Hộ nhà Lan' },
    steps: [
      {
        type: 'message',
        text: 'Cập nhật hồ sơ hộ: chuyển về Thành phố Hồ Chí Minh, Bến Thành',
        expect: {
          intent: 'update_household_profile',
          kind: 'PROPOSAL',
          answerIncludes: ['79/26743'],
          draftEntities: ['HOUSEHOLD_PROFILE'],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'provinceCode',
              value: '79',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'communeCode',
              value: '26743',
            },
          ],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'displayName' },
            { entityType: 'HOUSEHOLD_PROFILE', path: 'goals' },
          ],
        },
      },
      {
        type: 'correctField',
        entityType: 'HOUSEHOLD_PROFILE',
        path: 'provinceCode',
        value: '01',
        expect: {
          path: 'provinceCode',
          value: '01',
          state: 'CLARIFYING',
          draftEntities: ['HOUSEHOLD_PROFILE'],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'provinceCode',
              value: '01',
            },
          ],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'communeCode' },
          ],
          missingRequiredIncludes: ['householdLocation'],
        },
      },
      {
        type: 'correctField',
        entityType: 'HOUSEHOLD_PROFILE',
        path: 'communeCode',
        value: '00008',
        expect: {
          path: 'communeCode',
          value: '00008',
          state: 'CONFIRMING',
          draftEntities: ['HOUSEHOLD_PROFILE'],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'provinceCode',
              value: '01',
            },
          ],
        },
      },
      {
        type: 'assertHousehold',
        expect: {
          provinceCode: '01',
          communeCode: '00004',
          displayName: 'Hộ nhà Lan',
        },
      },
      {
        type: 'confirm',
        expect: {
          status: 'COMMITTED',
          delta: { farms: 0, sites: 0, units: 0, events: 0 },
          householdCheck: {
            provinceCode: '01',
            communeCode: '00008',
            displayName: 'Hộ nhà Lan',
          },
        },
      },
    ],
  },
  {
    id: 'household.midflow_goals_change_propagates',
    flow: 'household-profile',
    seed: { displayName: 'Hộ nhà Lan' },
    steps: [
      {
        type: 'message',
        text: 'Tôi muốn sửa thông tin cá nhân',
        expect: {
          intent: 'update_household_profile',
          kind: 'CLARIFY',
          clarificationIncludes: ['muốn sửa thông tin nào'],
          draftEntities: ['HOUSEHOLD_PROFILE'],
        },
      },
      {
        type: 'message',
        text: 'Mục tiêu của tôi là bán ra thị trường',
        expect: {
          intent: 'update_household_profile',
          kind: 'PROPOSAL',
          draftEntities: ['HOUSEHOLD_PROFILE'],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'goals',
              value: ['market_sale'],
            },
          ],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'sensitiveGroups' },
          ],
        },
      },
      {
        type: 'message',
        text: 'À không, tự cung tự cấp thôi',
        expect: {
          intent: 'update_household_profile',
          kind: 'PROPOSAL',
          answerIncludes: ['tự cung tự cấp'],
          draftEntities: ['HOUSEHOLD_PROFILE'],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'goals',
              value: ['family_food'],
            },
          ],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'sensitiveGroups' },
          ],
        },
      },
      {
        type: 'assertHousehold',
        expect: { goals: [], sensitiveGroups: [] },
      },
      {
        type: 'assertCounts',
        expect: { farms: 0, sites: 0, units: 0, events: 0 },
      },
      {
        type: 'wrongVersionConfirm',
        expectErrorCode: 'DRAFT_VERSION_CONFLICT',
      },
      {
        type: 'confirm',
        expect: {
          status: 'COMMITTED',
          delta: { farms: 0, sites: 0, units: 0, events: 0 },
          householdCheck: {
            goals: ['family_food'],
            sensitiveGroups: [],
          },
        },
      },
    ],
  },
  {
    id: 'household.multi_intent_planting_and_profile_update',
    flow: 'household-profile',
    steps: [
      {
        type: 'message',
        text: 'Hôm nay tôi trồng 1 luống cải ngọt. Nhà tôi có trẻ nhỏ, muốn bán ra thị trường.',
        expect: {
          intent: 'update_household_profile',
          kind: 'PROPOSAL',
          draftEntities: [
            'HOUSEHOLD_PROFILE',
            'SITE',
            'PRODUCTION_UNIT',
            'EVENT_LOG',
          ],
          draftPayload: [
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'intent',
              value: 'update_household_profile',
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'goals',
              value: ['market_sale'],
            },
            {
              entityType: 'HOUSEHOLD_PROFILE',
              path: 'sensitiveGroups',
              value: ['children'],
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'speciesLabel',
              value: 'Cải ngọt',
            },
            {
              entityType: 'PRODUCTION_UNIT',
              path: 'catalogStatus',
              value: 'VERIFIED',
            },
          ],
          draftPayloadExcludes: [
            { entityType: 'HOUSEHOLD_PROFILE', path: 'displayName' },
            { entityType: 'HOUSEHOLD_PROFILE', path: 'provinceCode' },
          ],
        },
      },
      {
        type: 'assertHousehold',
        expect: { goals: [], sensitiveGroups: [] },
      },
      {
        type: 'assertCounts',
        expect: { farms: 0, sites: 0, units: 0, events: 0 },
      },
      {
        type: 'confirm',
        expect: {
          status: 'COMMITTED',
          delta: { farms: 1, sites: 1, units: 1, events: 1 },
          householdCheck: {
            goals: ['market_sale'],
            sensitiveGroups: ['children'],
          },
          unitCheck: {
            speciesLabel: 'Cải ngọt',
            catalogStatus: 'VERIFIED',
          },
        },
      },
    ],
  },
];
