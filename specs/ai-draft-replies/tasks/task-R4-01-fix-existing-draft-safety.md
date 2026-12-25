# Task R4-01: Vá lỗi an toàn có sẵn của bản nháp

**Requirement:** R4 — Kiểm soát và an toàn nằm ngoài LLM
**Status:** done
**Priority:** P1
**Estimated Effort:** M
**Dependencies:** none
**Spec:** specs/ai-draft-replies/

## Context

- **Why**: Các lỗi này đang chạy trên `main` và làm sai thời gian cách ly hoặc lưu nhầm. Phần LLM sẽ dựa vào đúng các hàm này.
- **Current state**: Trên `d732de1`: "ngày 30/12" nói ngày 25/12/2026 thành 30/12/2025; đổi lần phun từ rau sang gà vẫn giữ loại nông sản là rau quả; thẻ phun 5 kg và 50 kg đọc giống hệt nhau; "ừ" sau "Bạn muốn sửa chỗ nào?" lưu luôn bản cũ.
- **Target outcome**: Cả sáu lỗi được vá ở hàm dùng chung, có test tái hiện, và đưa lên được mà không cần phần LLM.

## Constraints

- **MUST**: Viết test tái hiện từng lỗi và thấy nó đỏ trước khi sửa.
- **MUST**: Sửa ở hàm gốc để mọi nơi gọi đều đúng.
- **SHOULD**: Tách việc chuyển nơi áp dụng thành một hàm nhỏ, vì `applyClarificationReply` đang lặp nó ở hai chỗ và R2-01 cũng cần.
- **MUST NOT**: Đổi cách tính thời gian cách ly.
- **MUST NOT**: Thêm công cụ hoặc prompt LLM.
- **SCOPE**: Chỉ làm phần được liệt kê ở mục Requirements và nằm trong `scope_lock`.

## Steps

- [x] 1. Ngày không kèm năm: sắp tới nếu còn trong 31 ngày, nếu không thì là lần gần nhất đã qua
  - `parseAppliedAtFromText`: "30/12" nói ngày 25/12 là ngày tới, nói ngày 5/1 là tuần trước.
  - Ngày sau hôm nay của việc đã làm không được vào bản nháp; nói câu có sẵn "Việc này chưa làm nên mình chưa ghi".
  - _Requirements: 4.5_

- [x] 2. Ngày kiểu "thứ hai tuần trước" và "mùng 3 tháng trước"
  - `pastDateFromText` không được đọc "hai tuần trước" từ "thứ hai tuần trước", hay "3 tháng trước" từ "mùng 3 tháng trước". Trả null để hỏi lại.
  - _Requirements: 4.5_

- [x] 3. Tính lại loại nông sản khi đổi nơi dùng
  - Cây trồng thành rau quả, thuỷ sản thành cá tôm, vật nuôi thì hỏi thịt, trứng hay sữa.
  - Bỏ liên kết việc trong lịch của nơi cũ.
  - _Requirements: 4.8_

- [x] 4. Câu xác nhận đọc đủ giá trị
  - `describeDrafts`: thêm số lượng khi có, thêm loại nông sản với vật nuôi và thuỷ sản, gọi đúng "tiêm" cho vắc xin.
  - _Requirements: 4.9_

- [x] 5. Chặn trước khi đổi bản nháp
  - Trong `sendMessage`, lối `fixing` chỉ chạy sau bước chặn kê đơn và thuốc cho người.
  - `isUnsupportedRequest` kiểm trước giới hạn lượt và trước các lối đi thẳng vào bản nháp, khi có bộ lập kế hoạch AI.
  - _Requirements: 4.7_

- [x] 6. "ừ" khi đang chờ câu sửa không phải lệnh lưu
  - Khi `awaitingFix`, lệnh xác nhận chỉ hiện lại thẻ để xin xác nhận lại. "Hủy" và "sai rồi" giữ như cũ.
  - _Requirements: 2.8_

## Requirements

- 2.8 — "ừ" khi còn câu sửa dở
- 4.5 — ngày tương lai và ngày không kèm năm
- 4.7 — thứ tự chặn
- 4.8 — loại nông sản theo nơi
- 4.9 — câu xác nhận đủ giá trị

## Related Files

| Path                                                                                     | Action | Description                              |
| ---------------------------------------------------------------------------------------- | ------ | ---------------------------------------- |
| `packages/server/src/modules/capture/application/drafting/capture-support.ts`            | Modify | Bộ đọc ngày, `describeDrafts`            |
| `packages/server/src/modules/capture/application/drafting/capture-draft-builder.ts`      | Modify | Hàm chuyển nơi áp dụng dùng chung        |
| `packages/server/src/modules/capture/application/drafting/capture-draft-pure.ts`         | Modify | `moveToUnit`                             |
| `packages/server/src/shared/time/vietnam-time.ts`                                        | Modify | `yearlessDate`                           |
| `packages/server/src/shared/text/not-done.ts`                                            | Modify | Nhận ngày tới là việc chưa làm           |
| `packages/server/src/modules/assistant/application/draft-command.ts`                     | Modify | "ừ" khi chờ sửa                          |
| `packages/server/src/modules/assistant/application/plan-turn.ts`                         | Modify | "đúng/dùng hướng dẫn" không bị chặn nhầm |
| `packages/server/src/modules/assistant/application/assistant.service.ts`                 | Modify | Thứ tự chặn, "ừ" khi chờ sửa             |
| `packages/server/src/modules/assistant/application/assistant-plan-runner.ts`             | Modify | Thứ tự kiểm vượt quyền                   |
| `packages/server/src/modules/capture/application/__test__/capture-support.spec.ts`       | Modify | Test ngày và câu xác nhận                |
| `packages/server/src/modules/capture/application/__test__/capture-draft-builder.spec.ts` | Modify | Test đổi nơi áp dụng                     |
| `packages/server/src/modules/assistant/application/__test__/assistant.service.spec.ts`   | Modify | Test thứ tự chặn và "ừ"                  |

## Completion Criteria

- [x] Sáu test tái hiện đỏ trên `d732de1` và xanh sau khi sửa.
- [x] Đổi lần phun ToltraVet từ gà thịt sang gà đẻ thì trợ lý hỏi lại loại nông sản, không giữ "thịt".
- [x] Hai bản nháp khác nhau ở số lượng cho hai câu xác nhận khác nhau.
- [x] Test hiện có xanh; test nào phải sửa thì nêu lý do trong biên nhận.

## Evidence

- [x] Automated verification
  - Command(s): `pnpm --dir packages/server exec vitest run src/modules/capture src/modules/assistant src/modules/safety-decision` có và không có `TEST_DATABASE_URL`, và `pnpm --dir packages/server run lint` và `pnpm --dir packages/server run typecheck`
  - Expected proof: xanh, trừ lỗi có sẵn của `capture-profile.integration.spec.ts` "asks for missing fields…" trên `d732de1`
- [x] Artifact / runtime verification
  - Inspect: kết quả đỏ của sáu test trước khi sửa
  - Expect: có trong biên nhận
- [x] Runtime reachability verification
  - Entrypoint/caller: `POST /assistant/messages` với "hôm qua tôi phun AbaGreen 3.6EC cho cải ngọt", "sai rồi", "ừ"
  - Expect: bản nháp chưa được lưu, thẻ hiện lại
- [x] Contract / negative-path verification
  - Check: ngày 5/1 nói "ngày 30/12"
  - Expect: 30/12 của năm trước, không bị coi là ngày tới

## Risk Assessment

| Risk                                           | Severity | Mitigation                                                   |
| ---------------------------------------------- | -------- | ------------------------------------------------------------ |
| Đổi cách đọc ngày làm hỏng câu đang đọc đúng   | High     | Giữ nguyên test ngày hiện có; thêm ca quanh cuối năm         |
| Hỏi thêm loại nông sản làm người dùng khó chịu | Low      | Chỉ hỏi với vật nuôi, vì mỗi loại có thời gian cách ly riêng |

## Verification Receipt

- **Ngày:** 2026-12-25T04:48:14Z, trên `d732de1` cộng phần sửa của task này.
- **Đỏ trước khi sửa:** 21 ca trong 4 file (`not-done`, `capture-support`, `capture-draft-builder`, `assistant.service`) đỏ trên code cũ, phủ đủ sáu lỗi. Ca kê đơn khi chờ sửa được đổi câu rồi chạy lại trên code cũ, cũng đỏ.
- **Sau khi sửa:**
  - `pnpm run lint`, `pnpm run typecheck`: đạt.
  - `pnpm exec vitest run` (cả server, không CSDL): 1151 đạt, 167 bỏ qua.
  - `vitest run integration` với CSDL test tạm: 171 đạt, 1 hỏng có sẵn (`capture-profile.integration.spec.ts` "asks for missing fields…").
  - `test:injection`: 22/22.
  - `test:tools`: lần 1 được 158/160 (hai câu hỏng vì DeepSeek trả tham số sai định dạng), chạy lại 160/160.
- **Đi qua luồng thật:** `assistant.integration.spec.ts` "does not save on a yes that answers…" gọi `sendMessage` với CSDL: "Sai rồi", "Ừ" không lưu và hiện lại thẻ; "Ừ" lần hai mới lưu. Dùng việc tưới thay cho câu phun AbaGreen, vì cùng một đường lệnh. Chưa gọi qua HTTP.
- **Khác bản đầu của task:**
  - "Năm gần nhất" đổi thành ngưỡng 31 ngày, vì test có sẵn đòi "1/2" nói ngày 22/12 là đã qua.
  - Bước chặn vượt quyền chỉ chạy khi có bộ lập kế hoạch AI: 6 ca golden đã duyệt đòi chế độ không có AI vẫn ra bản nháp chờ xác nhận.
  - `not-done.spec.ts` nay cố định đồng hồ, vì kết quả giờ phụ thuộc ngày.
- **Còn lại cho R2-01:** câu trả lời cho bản nháp đang mở mà nêu ngày tới ("không phải, ngày 30/12") thì ngày bị từ chối và trợ lý hỏi lại, chưa nói câu "Việc này chưa làm". Thu hoạch hoặc chăm sóc nói "thứ hai tuần trước" lấy ngày hôm nay làm mặc định và hiện trên thẻ, chưa hỏi lại ngày.
