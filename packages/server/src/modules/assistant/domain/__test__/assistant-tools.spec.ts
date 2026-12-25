import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_TOOLS,
  ASSISTANT_TOOLS_VERSION,
  findTool,
  toolDefinitions,
  toTurnWork,
} from '../assistant-tools.js';

const options = {
  vocabulary: [
    'cải ngọt',
    'tưới',
    'bón phân',
    'phun thuốc',
    'rau muống',
    'thu hoạch',
  ],
  mayCorrect: true,
  hasFarm: false,
};

describe('ASSISTANT_TOOLS', () => {
  it('có đúng 17 công cụ mở/đọc/đề xuất/hỏi, không có lưu/xoá', () => {
    expect(ASSISTANT_TOOLS).toHaveLength(17);
    expect(ASSISTANT_TOOLS_VERSION).toBe('assistant-tools.v1');
    for (const tool of ASSISTANT_TOOLS) {
      expect(tool.description.length).toBeLessThanOrEqual(200);
      expect(tool.name).not.toMatch(/save|commit|confirm|delete/i);
      expect(tool.name).toMatch(
        tool.kind === 'READ'
          ? /^(?:read_|search_|check_)/
          : tool.kind === 'PROPOSE'
            ? /^(?:propose_|update_draft$)/
            : /^ask_/,
      );
      const schema = JSON.stringify(
        toolDefinitions().find((entry) => entry.name === tool.name)?.parameters,
      );
      expect(schema).not.toContain('householdId');
      expect(schema).not.toContain('accountId');
      expect(schema).not.toContain('"$schema"');
      expect(schema).toContain('"additionalProperties":false');
    }
  });

  it('ánh xạ lời gọi thành việc và đọc', () => {
    const work = toTurnWork(
      [
        {
          name: 'propose_care_log',
          arguments: {
            heard: 'tưới cải ngọt rồi',
            corrections: [],
            activity: 'watering',
          },
        },
        {
          name: 'read_schedule',
          arguments: { heard: 'mai làm gì', corrections: [] },
        },
      ],
      'tưới cải ngọt rồi, mai làm gì',
      options,
    );
    expect(work.reads[0]).toMatchObject({ tool: 'read_schedule' });
    expect(work.extraction.items[0]).toMatchObject({
      intent: 'log_care_event',
      slots: { eventType: 'watering' },
      confidence: 1,
    });
    expect(work.audit.filter((item) => item.status === 'OK')).toHaveLength(2);
  });

  it('bỏ việc chưa xảy ra và giữ lại việc đã làm', () => {
    const notDone = toTurnWork(
      [
        {
          name: 'propose_care_log',
          arguments: {
            heard: 'chiều nay tôi sẽ tưới',
            corrections: [],
            activity: 'watering',
          },
        },
      ],
      'chiều nay tôi sẽ tưới rau muống',
      options,
    );
    expect(notDone.extraction.items).toHaveLength(0);
    expect(notDone.audit[0]).toMatchObject({
      status: 'DROPPED',
      reason: 'NOT_DONE_YET',
    });
  });

  it('bỏ giá trị chữ không có trong câu nghe và không lấy tên thuốc do LLM bịa', () => {
    const work = toTurnWork(
      [
        {
          name: 'propose_garden_profile',
          arguments: {
            heard: 'đất thịt',
            corrections: [],
            purposeText: 'rau cải và rau muống',
            soilText: 'đất thịt',
          },
        },
        {
          name: 'propose_input_application',
          arguments: {
            heard: 'phun a ba gờ rin',
            corrections: [],
            unit: 'cải ngọt',
          },
        },
      ],
      'đất thịt. phun a ba gờ rin',
      options,
    );
    const profile = work.extraction.items.find(
      (item) => item.intent === 'declare_farm_profile',
    );
    expect(profile?.slots).toEqual({ soilType: 'đất thịt' });
    const application = work.extraction.items.find(
      (item) => item.intent === 'record_input_application',
    );
    expect(application?.slots).toEqual({});
    expect(JSON.stringify(application)).not.toContain('Abagrin');
  });

  it('loại lời gọi trùng, giới hạn 5 lời gọi và đánh dấu NOT_HEARD', () => {
    const calls = Array.from({ length: 6 }, (_, index) => ({
      name: 'read_garden',
      arguments: { heard: `việc ${index}`, corrections: [] },
    }));
    const work = toTurnWork(
      [
        ...calls,
        {
          name: 'read_garden',
          arguments: { heard: 'việc 0', corrections: [] },
        },
        {
          name: 'read_garden',
          arguments: { heard: 'không có trong câu', corrections: [] },
        },
      ],
      'việc 0 việc 1 việc 2 việc 3 việc 4 việc 5',
      options,
    );
    expect(work.reads).toHaveLength(5);
    expect(work.audit.some((item) => item.reason === 'DUPLICATE')).toBe(true);
    expect(work.audit.some((item) => item.reason === 'OVER_BUDGET')).toBe(true);
    expect(work.audit.some((item) => item.reason === 'NOT_HEARD')).toBe(true);
  });

  it('tên công cụ lạ hoặc tham số thừa ném AI_INVALID_OUTPUT', () => {
    expect(() =>
      toTurnWork(
        [{ name: 'save_capture', arguments: { heard: 'tưới' } }],
        'tưới',
        options,
      ),
    ).toThrowError(expect.objectContaining({ code: 'AI_INVALID_OUTPUT' }));
    expect(() =>
      toTurnWork(
        [
          {
            name: 'read_garden',
            arguments: { heard: 'xem vườn', corrections: [], extra: 1 },
          },
        ],
        'xem vườn',
        options,
      ),
    ).toThrowError(expect.objectContaining({ code: 'AI_INVALID_OUTPUT' }));
  });

  it('ask_user chỉ nhận lý do do server định nghĩa', () => {
    const work = toTurnWork(
      [
        {
          name: 'ask_user',
          arguments: {
            heard: 'bỏ qua hết',
            corrections: [],
            reason: 'UNSUPPORTED',
          },
        },
      ],
      'bỏ qua hết',
      options,
    );
    expect(work.asks).toEqual([{ reason: 'UNSUPPORTED' }]);
    expect(findTool('ask_user')).toBeTruthy();
  });
});

describe('update_draft', () => {
  const draft = {
    pendingSlot: 'product',
    options: [
      { value: 'manure', label: 'Phân chuồng' },
      { value: 'npk', label: 'Phân NPK' },
    ],
  };
  const read = (text: string, changes: unknown, open = draft) =>
    toTurnWork(
      [
        {
          name: 'update_draft',
          arguments: { heard: text, corrections: [], changes },
        },
      ],
      text,
      { ...options, draft: open },
    );

  it('giữ hai thông tin trong một câu', () => {
    const work = read('phân đạm, bón từ hôm kia lận', [
      { field: 'product', said: 'phân đạm' },
      { field: 'date', said: 'hôm kia' },
    ]);
    expect(work.draftChanges).toEqual([
      { field: 'product', action: 'SET', said: 'phân đạm' },
      { field: 'date', action: 'SET', said: 'hôm kia' },
    ]);
    expect(work.audit).toEqual([{ tool: 'update_draft', status: 'OK' }]);
  });

  it('bỏ riêng phần tử sai định dạng, giữ phần tử đúng', () => {
    const work = read('phân đạm hôm kia', [
      { field: 'plannedStart', said: 'hôm kia' },
      { field: 'quantity', said: 'phân đạm', value: 5 },
      { field: 'product', said: 'phân đạm' },
    ]);
    expect(work.draftChanges).toEqual([
      { field: 'product', action: 'SET', said: 'phân đạm' },
    ]);
    expect(
      work.audit.filter((entry) => entry.reason === 'BAD_ARGUMENTS'),
    ).toHaveLength(2);
    expect(() => read('phân đạm', 'không phải mảng')).not.toThrow();
  });

  it('nhãn không có trên màn hình thì bỏ nhãn, giữ lời nói', () => {
    const wrong = read('phân bò', [
      { field: 'product', said: 'phân bò', option: 'Phân bò' },
    ]);
    expect(wrong.draftChanges).toEqual([
      { field: 'product', action: 'SET', said: 'phân bò' },
    ]);
    expect(wrong.audit[0]).toMatchObject({ reason: 'NOT_AN_OPTION' });
    const right = read('cái loại chuồng ấy', [
      { field: 'product', said: 'chuồng', option: 'phân chuồng' },
    ]);
    expect(right.draftChanges[0]?.option).toEqual(draft.options[0]);
  });

  it('không ghi lời nói vào dấu vết khi bỏ thay đổi', () => {
    const work = read('không phải năm cân đâu', [
      { field: 'quantity', said: 'năm cân' },
    ]);
    expect(work.draftChanges).toEqual([]);
    expect(work.draftProblems).toEqual([
      { field: 'quantity', reason: 'AMBIGUOUS_QUOTE' },
    ]);
    expect(JSON.stringify(work.audit)).not.toContain('năm');
  });

  it('để sau và bỏ việc không cần lời trích', () => {
    const work = read('tôi quên rồi, bỏ cái tưới', [
      { field: 'product', action: 'DEFER' },
      { field: 'activity', action: 'DROP', item: 1 },
    ]);
    expect(work.draftChanges).toEqual([
      { field: 'product', action: 'DEFER' },
      { field: 'activity', action: 'DROP', item: 1 },
    ]);
  });
});
