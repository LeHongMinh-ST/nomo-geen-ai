# Nghiên cứu & quyết định thiết kế

## Summary

- **Feature**: `subscription-plans-admin`
- **Discovery Scope**: Extension (mở rộng hệ thống sẵn có, có đăng nhập, schema và giao diện mới)
- **Key Findings**:
  - Chưa có gói cước, thanh toán hay hạn mức theo hộ. Chỉ có `isPlanRateLimited` (20 lượt/phút, 400 lượt/24 giờ) cho bước lập kế hoạch của trợ lý.
  - Mọi câu trả lời AI đều đi qua `AdvisoryService.generateAnswer`, mọi lần quét đều đi qua `DiagnosisService.createCase`: chỉ cần hai điểm trừ lượt.
  - Hạn mức theo ngày như mock (10 lượt AI/ngày) làm gói 29.000đ lỗ nặng nếu người dùng xài hết; phải tính theo tháng.

## Evidence Summary

- **Codebase Scout**: Required
  - Kết quả: xem bảng Codebase Scout bên dưới.
  - Relevant files/modules: `advisory`, `assistant`, `diagnosis`, `ai-gateway`, `access-household`, `shared/auth`; PWA `routes/+layout.*`, `features/{ai-center,farm,profile}`, `lib/components`.
  - Existing patterns/contracts: module DDD 4 lớp, `DomainError`, `@Public()`, cookie refresh `HttpOnly` + CSRF double-submit, gateway `index.ts` cho từng feature.
  - Tests or checks affected: test tích hợp và e2e hỏi AI nhiều lần trên một tài khoản mới; `model-router.service.spec.ts` giả lập `AiCallLogService`.
- **External / Current Research**: Required (giá nhà cung cấp AI)
  - Primary sources: bảng giá DeepSeek và Voyage, đọc ngày 2026-12-24.
  - Current constraints: giá giờ cao điểm gấp đôi giờ thấp điểm; TTS của DeepSeek đắt hơn cả câu trả lời.
- **Selected Decision**:
  - Decision: sổ ghi từng lượt (`UsageCharge`) trong PostgreSQL, khoá theo hộ khi trừ; gói là bản ghi `Plan` admin sửa được; admin có bảng và phiên đăng nhập riêng.
  - Why it fits the current codebase: dùng Prisma, transaction và lỗi miền sẵn có, không thêm thư viện hay hạ tầng.
  - Why it fits current external constraints: hạn mức tháng giữ chi phí AI tối đa thấp hơn giá bán.
- **Rejected Alternatives**:
  - Bảng đếm theo ngày (`DailyUsage`, bản đề xuất đầu) — khó hoàn lượt đúng một lần và không gắn với kỳ thuê bao.
  - Đếm từ `AiCallLog` — bảng này là số đo, ghi lỗi thì bỏ qua, nên không dùng làm sổ tính tiền được.
  - Hạn mức key/value như `ServicePlanLimit` của `nomo-green` — ở đây chỉ có hai hạn mức, hai cột là đủ.
  - Dùng `Account.role = ADMIN` cho trang admin — người dùng yêu cầu tách bảng riêng.
  - Lọc chunk admin khỏi service worker bằng `manifestTransforms` — thư viện bỏ transform mặc định khi có khai báo này, làm mất `200.html`; lợi ích chỉ vài chục KB.
  - Chép component React của `nomo-green` — app này dùng Svelte.
- **Remaining Gaps / Questions**: xem mục Open Questions cuối tài liệu.
- **Downstream Task & Test Implications**:
  - Task implication: cần công tắc `QUOTA_ENFORCED`; phải tách `/admin` khỏi guard đăng nhập của nông hộ.
  - Test/verification implication: test trừ lượt đồng thời phải chạy với PostgreSQL thật (`TEST_DATABASE_URL`).

## Codebase Scout

| Area                  | Finding                                                                                        | Evidence / Path                                                                   | Implication                                               |
| --------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Điểm trừ câu hỏi      | Một nơi duy nhất gọi `llm.generateAnswer`; nhánh an toàn và cache trả về trước đó              | `packages/server/src/modules/advisory/application/advisory.service.ts`            | Trừ ngay trước lời gọi này                                |
| Lượt trợ lý           | 8 chỗ gọi `advisoryWithDraftReminder` trong một lượt có thể rẽ nhánh                           | `packages/server/src/modules/assistant/application/assistant.service.ts`          | Trừ theo mã lượt để không trừ hai lần                     |
| Nhánh tư vấn sản phẩm | Bỏ nội dung khi `answerKind` khác `GROUNDED`                                                   | cùng file, đoạn `Mình chưa biết sản phẩm`                                         | Phải chuyển tiếp tín hiệu hết lượt                        |
| Điểm trừ lần quét     | `createOrReplay` + transaction tạo ca và outbox                                                | `packages/server/src/modules/diagnosis/application/diagnosis.service.ts`          | Trừ trong cùng transaction                                |
| Quét thất bại         | Hai chỗ `setStatus(..., 'FAILED', ...)`                                                        | `packages/server/src/modules/diagnosis/application/diagnosis-analysis.handler.ts` | Hoàn lượt tại đây                                         |
| Mọi lời gọi AI        | Đi qua `ModelRouterService.execute`                                                            | `packages/server/src/modules/ai-gateway/application/model-router.service.ts`      | Một chỗ đặt trần chống spam                               |
| Đăng nhập             | `Account` luôn gắn một `Household`; JWT mang `householdId`                                     | `access-household/application/{auth,token}.service.ts`                            | Admin cần luồng riêng, không có hộ                        |
| Cookie                | Tên và đường dẫn cookie là hằng số, chỉ `auth.controller.ts` dùng                              | `access-household/api/auth-cookies.ts`                                            | Chuyển sang `shared/auth` và nhận tên cookie              |
| Seed                  | Mật khẩu mặc định `NomoGreen@123` khi thiếu biến môi trường; `make prod-seed` chạy cùng file   | `packages/server/prisma/seed.ts`, `make/prod.mk`                                  | Chặn mật khẩu mặc định trên production                    |
| Guard PWA             | Mọi path ngoài `PUBLIC_PATHS` bị đẩy về `/login`                                               | `packages/pwa/src/routes/+layout.ts`                                              | `/admin` phải thoát sớm                                   |
| Layout PWA            | Nạp thanh offline, cỡ chữ hộ, ẩn thanh cuộn toàn app                                           | `packages/pwa/src/routes/+layout.svelte`, `lib/styles/base.css`                   | Admin tắt các phần này                                    |
| Quy tắc cấu trúc      | Thẻ `<input>`, `<select>`, `<textarea>` chỉ được nằm trong `lib/components`                    | `tools/check-frontend-structure.mjs`                                              | Kit admin đặt ở `lib/components/admin`                    |
| Service worker        | `globPatterns` lấy mọi `client/**/*.{js,css,woff2}`                                            | `packages/pwa/vite.config.ts`                                                     | Loại font admin bằng `globIgnores`; chunk admin để nguyên |
| Hàng đợi offline      | Lỗi 4xx được coi là lỗi vĩnh viễn, không gửi lại                                               | `packages/pwa/src/lib/offline/outbox.svelte.ts`                                   | HTTP 402 không gây gửi lặp                                |
| Staleness             | `voice-tool-orchestration/spec.json` ghi `pending` nhưng code đã vào `main` (commit `8cafe3d`) | `git log`                                                                         | Không chặn spec này; không sửa spec kia                   |

### Mẫu tham chiếu ở `/home/minhlh-hapo/code/nomo-green` (chỉ đọc)

| Phần                     | File                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------- |
| Token, bố cục, component | `DESIGN.md` mục 2–8, `packages/ui/src/tokens.css`, `packages/ui/src/table.css`         |
| Khung admin              | `apps/nomo-green/src/kernel/components/layout/app-shell.tsx`, `sign-in-card.tsx`       |
| Gói dịch vụ              | `apps/nomo-green/src/features/service-plan/components/*.tsx`, `constants.ts` (câu chữ) |
| Schema gói               | `apps/api/src/kernel/core/database/schema` model `ServicePlan`, `OrgProduct`           |
| Tách admin               | migration `20261003150000_split_admin_user`                                            |

## External / Current Research

| Question              | Source                                              | Finding                                                                                                                              | Decision Impact          |
| --------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ |
| Giá `deepseek-flash`  | <https://api-docs.deepseek.com/quick_start/pricing> | Giờ cao điểm 0,30 USD/1 triệu token vào, 1,20 USD ra; giờ thấp điểm bằng một nửa. Cao điểm 01–04h và 06–10h UTC, thứ Hai đến thứ Sáu | Tính theo giá cao điểm   |
| Giá ASR, TTS DeepSeek | cùng trang                                          | ASR 0,116 USD/giờ; TTS 0,45 USD/10.000 ký tự (đang giảm 50%, không ghi ngày hết)                                                     | Giữ VieNeu cho giọng đọc |
| Giá embedding         | <https://docs.voyageai.com/docs/pricing>            | `voyage-3.5` 0,06 USD/1 triệu token                                                                                                  | Không đáng kể            |

## Research Log

### Chi phí một lượt

- **Context**: định hạn mức sao cho gói không lỗ khi dùng hết.
- **Sources Consulted**: `AiCallLog` trên DB dev (50 `assistant.answer`, 256 `capture.intent`, 64 `diagnosis.vision` có số token), bảng giá trên, tỷ giá 26.300đ.
- **Findings**:
  - Câu trả lời 2.625 token vào / 971 token ra: khoảng 51đ. Hiểu ý định 971 / 300: khoảng 17đ. ASR 10 giây: khoảng 8,5đ.
  - `assistant.plan` chưa có log; ước tính 4.000 / 200 token: khoảng 38đ. **Đây là ước tính.**
  - Câu hỏi trọn vẹn khoảng 115đ, dùng 150đ để tính. Lần quét trung bình 21đ, p90 51đ, dùng 60đ để tính.
- **Implications**: gói 29.000đ (70 câu, 50 lần quét, 60 lượt ghi nhật ký) tốn tối đa khoảng 17.300đ; gói 49.000đ (130, 80, 60) khoảng 28.100đ.

## Architecture Pattern Evaluation

| Option                                           | Description          | Strengths                     | Risks / Limitations                        | Notes                              |
| ------------------------------------------------ | -------------------- | ----------------------------- | ------------------------------------------ | ---------------------------------- |
| Module `billing` + `admin-access` trong monolith | Theo mẫu DDD hiện có | Transaction chung với ca quét | Thêm hai module                            | **Chọn**                           |
| Dịch vụ tính cước riêng                          | Tách tiến trình      | Mở rộng độc lập               | Mất transaction chung, thừa cho quy mô này | Loại                               |
| Admin là package SvelteKit riêng                 | Tách bundle          | Độc lập hoàn toàn             | Thêm một lần build, deploy, tunnel         | Loại; route đã được tách chunk sẵn |

## Design Decisions

### Decision: Hết lượt trong trò chuyện là một câu trả lời, không phải lỗi HTTP

- **Alternatives Considered**: trả 402 cho cả tin nhắn; trả câu trả lời cố định.
- **Selected Approach**: trả câu trả lời `FALLBACK` kèm `quota`. Riêng quét ảnh trả 402.
- **Rationale**: giống cách `RATE_LIMITED_ANSWER` đang làm; đọc được thành tiếng; bản nháp đang mở không bị mất.
- **Status**: Accepted

### Decision: Lượt gắn với `subscriptionId`

- **Selected Approach**: lượt miễn phí có `subscriptionId = null` và được đếm trọn đời; lượt trả phí đếm theo kỳ của thuê bao.
- **Rationale**: gói mới luôn bắt đầu với hạn mức đầy; hết hạn thì không được cấp lại lượt miễn phí.
- **Status**: Accepted

### Decision: Chuyển API nội dung sang `AdminUser`

- **Context**: `EDITOR`/`ADMIN` trong `Account` đang dùng cho API tri thức, tin tức, thời tiết và nhật ký duyệt.
- **Selected Approach**: người dùng chọn chuyển luôn (validate ngày 2026-12-24). Chép tài khoản sang `AdminUser` với cùng `id`; 30 route nội dung dùng `@AdminOnly('ADMIN', 'EDITOR')`; bỏ `@Roles` và `RolesGuard`.
- **Rationale**: các cột người tạo, người duyệt không có khoá ngoại tới `Account`, nên giữ `id` là giữ được lịch sử.
- **Trade-offs**: script nạp dữ liệu, seed và e2e phải đổi theo; biên tập viên phải đặt lại mật khẩu.
- **Status**: Accepted

## Risks & Mitigations

- Trừ lượt đồng thời vượt hạn mức — khoá dòng `Household` bằng `FOR UPDATE`, có test song song.
- Bật hạn mức làm hỏng luồng cũ — công tắc `QUOTA_ENFORCED`, mặc định tắt.
- Tạo nhiều tài khoản để lấy lượt miễn phí — chấp nhận ở đợt này; hai lượt miễn phí tốn khoảng 210đ, nhưng nhắn tin tới trần 200 lời gọi mỗi ngày có thể tốn khoảng 5.500đ mỗi ngày.
- Âm thanh nén mạnh: 2 MB ở 16 kbps dài khoảng 17 phút, tức khoảng 890đ một lần theo giá ASR ở trên. 60 lần mỗi ngày là khoảng 53.000đ, mức xấu nhất cho một tài khoản cố tình phá. Nếu thấy trong số liệu thật thì đọc thời lượng tệp để chặn.

## Open Questions

Không còn câu hỏi chặn việc triển khai. Các câu trả lời nằm ở `reports/validate-log.md`. Chi phí server thật mỗi tháng chưa có, nên điểm hoà vốn chưa tính lại được; điều này không ảnh hưởng thiết kế.

## References

- [DeepSeek Pricing](https://api-docs.deepseek.com/quick_start/pricing) — giá model, ASR, TTS
- [Voyage Pricing](https://docs.voyageai.com/docs/pricing) — giá embedding
- `docs/phan-tich-nghiep-vu.md` QA-13 và câu hỏi mở số 10 — nguồn gốc con số trên mock
