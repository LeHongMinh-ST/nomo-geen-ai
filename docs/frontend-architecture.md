# Kiến trúc frontend PWA

Quy chuẩn source cho `packages/pwa`, dùng **SvelteKit 3 (SPA tĩnh)** và học bố cục feature-based của frontend Nomo Green (apps/nomo-green + packages/ui + tools checker). Cấu trúc `features`/`kernel` chỉ là cách tổ chức tham khảo; mọi quy ước SvelteKit vẫn là nền tảng: route trong `src/routes`, code dùng chung trong `src/lib`, import qua subpath `#lib`.

## 1. Phân lớp theo chuẩn SvelteKit 3

| Lớp / vị trí                                  | Đường dẫn                                                                                                  | Trách nhiệm                                                                                                                                                                                                    |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routes                                        | `src/routes/`                                                                                              | Cây route SvelteKit (`+page.svelte`, `+layout.svelte`, `+layout.ts`, `+error.svelte`, `+page.ts`, `+server.ts` khi có backend ngay trong app). Chỉ compose màn hình, không chứa logic nghiệp vụ hay markup lớn |
| Lib                                           | `src/lib/`                                                                                                 | Toàn bộ code ngoài route; import qua subpath `#lib` khai báo trong `package.json`                                                                                                                              |
| Features                                      | `src/lib/features/<name>/`                                                                                 | Một năng lực sản phẩm: UI, copy, kiểu dữ liệu, truy vấn, test và gateway public                                                                                                                                |
| Kernel                                        | `src/lib/kernel/`                                                                                          | Hạ tầng dùng chung toàn app: navigation/chuyển màn, app shell, provider, guard                                                                                                                                 |
| UI kit                                        | `src/lib/components/`                                                                                      | Design System kit dùng chung                                                                                                                                                                                   |
| Styles / icons / offline / query / perf / pwa | `src/lib/styles/`, `src/lib/icons/`, `src/lib/offline/`, `src/lib/query/`, `src/lib/perf/`, `src/lib/pwa/` | Tài nguyên và hạ tầng không gắn nghiệp vụ                                                                                                                                                                      |
| Server-only                                   | `src/lib/server/`                                                                                          | Dành riêng cho code chỉ chạy server nếu sau này bật SSR/API route; hiện app là SPA tĩnh nên chưa dùng                                                                                                          |

File chuẩn ở `src/`:

- `app.html`: template HTML (meta, icon, preload font, `%sveltekit.assets%`, `data-sveltekit-preload-code="viewport"`, `data-sveltekit-preload-data="tap"`).
- `app.css`: Tailwind + token CSS.
- `app.d.ts`: khai báo namespace `App` (Error/Locals/PageData/PageState/Platform).
- `ambient.d.ts`: khai báo module ambient (`virtual:pwa-register`), theo khuyến nghị SvelteKit docs tách khỏi `app.d.ts`.
- `hooks.client.ts`: hook `init` của client — khởi tạo đồng bộ một lần trong browser (install manager, web vitals), đăng ký service worker production không await để không trễ hydration.
- `hooks.server.ts` / `hooks.ts`: chỉ thêm khi có server-side handling.

**Alias import chuẩn SvelteKit 3:** SvelteKit 3 đã bỏ `$lib`; dùng package.json subpath imports trong `packages/pwa/package.json`:

```json
"imports": {
  "#lib": "./src/lib",
  "#lib/*": "./src/lib/*"
}
```

`tsconfig.json` map paths tương ứng để svelte-check/TS resolve `#lib`; `vitest.config.ts` alias `#lib` về `src/lib`. Không tạo thêm `#features/*`, `#kernel/*` hay alias khác.

## 2. Layout chuẩn của một feature

```text
src/lib/features/<name>/
├── components/       # UI riêng của feature
├── __test__/         # unit test đặt cạnh code
├── constants.ts      # copy tiếng Việt (as const), route/query key/API path
├── types.ts          # kiểu domain (khi cần)
├── queries.ts        # TanStack Query/API hooks (khi cần)
├── schema.ts         # validation (khi cần)
└── index.ts          # public gateway — bên ngoài chỉ import từ đây
```

Quy tắc:

- Feature khác **chỉ** import `#lib/features/<name>`, không import `components/...`, `constants...` hay đường dẫn nội bộ.
- Không tạo `src/components/`; component nghiệp vụ thuộc feature, component dùng chung thuộc `src/lib/components/` (UI kit) hoặc `src/lib/kernel/`.
- `constants.ts` giữ toàn bộ copy tiếng Việt dưới dạng `as const`; code/identifier/comment viết tiếng Anh. Không đưa chuỗi hiển thị vào DB.
- Route `+page.svelte` chỉ compose màn hình từ feature, ví dụ:

```svelte
<script lang="ts">
	import { HomeScreen } from '#lib/features/home';
</script>

<HomeScreen />
```

- Feature mới: tạo thư mục theo layout trên, khai báo gateway `index.ts`, thêm test trong `__test__/`, rồi kiểm tra bằng `pnpm check:structure`.

### 2.1. Bộ component base và domain 0-text đã dựng

- **Base UI kit (`src/lib/components/`)**:
  - Form/picker: `FormField`, `TextAreaField`, `SelectCombobox` (single/multi qua `value`/`values`, `onSearch` async + `loading`), `NumberUnitInput` (quy đổi đơn vị theo `UnitOption`, badge `~` ước tính, trạng thái ok/warn/error), `DateTimePicker` + `TimeSlotPicker` (custom, không dùng native picker; preset Bây giờ/Sáng mai/Chiều nay/Giờ khác), `Checkbox`, `Radio`, `Switch` (label/description/error/required), `OtpInput`, `PhoneField`, `ResendTimer`.
  - Feedback/navigation: `InlineBanner`, `ProgressBar`, `ProgressSteps`, `WizardStepper` (bước hiện tại/tổng, optional, `onBack`/`onSkip`), `ActionSheet`, `Accordion`, `CarouselDots`, `OnboardingSlides`, `SettingRow`, `ShareSheet`, `Avatar`.
  - Media/chart: `AudioPlayer`, `VoiceNote`, `Gauge`, `HealthScoreGauge`, `LineChart`, `BarChart`, `Sparkline` (có `unit`/`source`; chart dùng SVG thuần, nạp động bằng `import()` ở màn dùng để không làm nặng bundle route đầu; trang `/design-system` minh họa bằng `component-gallery-charts.svelte` nạp động). `pnpm --dir packages/pwa build` tự chạy `tools/check-pwa-bundle-budget.mjs` để chặn route >150 KB gzip và bảo đảm chunk chart là dynamic entry không nằm trong bundle đầu `/design-system`.
  - Tất cả export qua `src/lib/components/index.ts`; types chung ở `src/lib/components/types.ts`.
- **Feature `capture` (`src/lib/features/capture/`)**:
  - Contract `EntityDraft`, `DraftSlotError`, `field_provenance`, `DraftScheduleItem`, `OfflineQueueItem`, `CaptureStatus`, `CaptureFallbackAction` tại `types.ts`; helper `formatDraftRows()`/`formatSlotLabel()` tại `draft-display.ts` dùng đúng path `bundle[i].payload.*`; copy tiếng Việt mới ở `constants.ts`.
  - Component: `VoiceCaptureSheet` (giữ để nói/bấm ghi, timer/waveform, nghe lại trước khi gửi, `offline`, quyền mic/denied, xử lý, asr-low, fallback gõ tay, haptic, không auto-commit), `VoiceMicFab`, `AssistantQuestionBubble` (câu hỏi tối đa 15 từ, Nghe đọc/Để sau), `UserTranscriptBubble`, `OptionChipGroup` (tối đa 4 ứng viên, chip Khác/Để sau/Không biết qua `fallbackActions`), `IntentClarifySheet`, `DraftConfirmationCard` (badge `~`/`?`, nguồn, loài UNVERIFIED, lỗi validation theo slot, stale draft + tải lại, loading, nghe đọc), `DraftEntityRow`, `FieldProvenanceBadge`, `DraftEditSheet` (chip/voice/text, ghi chú bỏ gợi ý cũ khi đổi slot phụ thuộc), `DraftSchedulePreview`, `CaptureStatusBanner` (đang xử lý/nghe rõ/chưa lưu/đã chuyển lời/đã lưu + hành động), `OfflineCaptureQueue` (chờ mạng/đang xử lý/đã chuyển lời/đã lưu/lỗi + thử lại/hủy/xem lịch/hoàn tác).
- **Offline outbox (`src/lib/offline/`)**:
  - `outbox-model.ts` + `db.ts`: Dexie `NomoGreenDb` (bảng `outbox`, `cache`); `OutboxItem` có modality `voice | text | chip | image | confirm`, `householdId`/`accountId` và `clientSessionId` (nhóm lượt nhập trước khi có server session). Dexie được nạp động (`import('./db')`) để không vào bundle đầu của route.
  - `outbox.svelte.ts`: `createOutbox()` với `OutboxStore` injectable (`createMemoryOutboxStore` cho unit test jsdom không có IndexedDB, `createDexieOutboxStore` mặc định) và `getScope` theo hộ/tài khoản; `enqueue()` dedupe theo `idempotencyKey` hoặc `clientTurnId` trong phạm vi hộ hiện tại; `drain()` xử lý FIFO chỉ khi `navigator.onLine !== false` và chỉ item thuộc scope hiện tại, lỗi mạng/5xx giữ `pending` + tự retry backoff (kể cả khi `navigator.onLine` vẫn true), 4xx → `failed` (không tự retry), `retry(id)` dùng lại đúng key đã lưu (hiện cả cho item `pending`), `discard(id)`/`discardByKey()`, `clear()`, `items` reactive + `subscribe()` theo scope, tự drain khi có sự kiện `online`. Dedupe dựa trên một tab/app instance (Dexie chưa dùng transaction chung cho kiểm tra + add).
  - `outbox-session.ts`: bridge để auth xoá toàn bộ outbox khi logout/401/đổi hộ và resume drain khi session restore/login.
  - `app-outbox.ts`: handlers cho capture turn/voice audio/confirm và ảnh chẩn đoán; nhóm turn offline trước khi có session dùng chung `clientSessionId` và `ctx.assignSession()` gán server session cho cả nhóm; ảnh lưu `mediaId`/`caseId`/`unitId`/`speciesId` và `idempotencyKey` cố định theo ảnh để retry không upload lại hoặc tạo case trùng (server idempotent theo `(householdId, idempotencyKey)` cho `POST /diagnosis/cases`). `appOutbox` singleton scope theo `authState.session` (`householdId` + `accountId`); auth cache tạm profile không bí mật trong localStorage để mở lại app offline và vẫn thấy hàng đợi, token vẫn chỉ ở memory/HttpOnly cookie.
  - Capture store khi mount adopt item của hộ hiện tại để reload offline vẫn giữ ownership/queue; `reset()`/`cancel()` dọn item chờ của phiên; `/capture?case=` đặt `captureStep='queued'` khi có ảnh chờ và dùng `clientTurnId`/`idempotencyKey` cố định theo ảnh đang chọn để chặn double-tap; giao diện queue tiếng Việt hiển thị đúng loại capture, có nút thử lại cho cả `pending` và `failed`.
- **Feature `assistant` (`src/lib/features/assistant/`)**:
  - Nối Advisory API thật (`POST /advisory/questions`, feedback, `GET /advisory/conversations`, chi tiết hội thoại, đóng hội thoại); map `answerKind` (`GROUNDED/FALLBACK/ESCALATE/REFUSED`), disclaimer và citation theo `chunkId` tại `advisory.ts`; lịch sử hội thoại trong `AssistantSheet` lấy từ backend.
  - `read-aloud.svelte.ts`: bộ điều khiển dùng chung gọi `POST /speech/tts`, chuẩn hoá signed media URL theo origin API, phát audio, hủy request cũ khi đổi câu trả lời/đóng sheet, gom lỗi tổng hợp/phát audio thành một thông báo; dùng ở màn trả lời `/voice` và từng câu trả lời trong lịch sử `AssistantSheet`.
  - `AiAnswerCard` (kết luận + tối đa 3 bước/lý do + trạng thái answerKind + nguồn + độ tin cậy + ảnh lazy + feedback + actions + disclaimer + trạng thái lỗi/fallback Q&A + nút Nghe đọc; không bịa nguồn), `AiSources`, `AiProcessingSteps`, `SuggestedQuestionChips`, `ChatHistoryList`.
- **Feature `camera` (`src/lib/features/camera/`)**:
  - Contract `CameraMode`, `CameraPermission`, `DiagnosisResult`, `DiagnosisPossibility`, `IpmMeasure`, `PlantIdentification`, `LabelProductData`, `UnknownProductVariant` tại `types.ts`; copy tiếng Việt tại `constants.ts`; export qua gateway `index.ts`.
  - Camera/chất lượng ảnh: `CameraCaptureOverlay` (chế độ chẩn đoán với khung lá/thân/quả và chế độ đọc nhãn với 3 vùng chữ, flash, thư viện, nút chụp 84px, trạng thái `idle/requesting/ready/denied/error` + thử lại), `ImageQualityHint` (mờ/tối/xa, xem lại ảnh, loading/error/empty), `PhotoAnalysisProgress` (scanline, các bước phân tích, hủy, lỗi mạng/offline → lưu hàng đợi, đã lưu + hoàn tác).
  - Chẩn đoán & nhận diện cây: `DiagnosisResultCard` (tên bệnh + khoa học, tin cậy %, mức nghiêm trọng, dấu hiệu, cảnh báo tin cậy thấp, disclaimer, loading/error/empty/saved/undo), `PossibilityList` (kết quả khác + %), `IpmPlanList` (luôn sắp canh tác → sinh học → hóa học, chỉ hiển thị hoạt chất/liều khi dữ liệu cha cung cấp), `PlantIdentificationCard` (loài, giai đoạn ước đoán, nhu cầu chăm sóc, cảnh báo vùng, CTA thêm vào trang trại + added/undo/loading/error/empty).
  - Đọc nhãn: `LabelResultCard` (OCR confidence, tên/loại/hoạt chất/hàm lượng/nhóm độc/đối tượng/liều/cách ly–ngưng thuốc/độc ong cá/bảo hộ/hạn dùng, giải thích bình dân, CTA sửa tay/kiểm tra trước khi phun), `LabelFactRow`, `LabelEditSheet` (sửa tay trong bottom sheet, loading/error/validation), `UnknownProductNotice`. Khi không đọc rõ (`legible=false`, OCR dưới ngưỡng hoặc thiếu confidence) hoặc không có CSDL (`catalogMatched=false`), card hiển thị thông báo tối đa mức B và **không** kết luận An toàn.
  - Tất cả component pure/controlled (props typed + callback, không fetch API, không tự tính A/B/C, không bịa hoạt chất/liều), không dùng native control/picker ngoài kit, hỗ trợ touch ≥44px, CTA chính 52px, focus-visible, chữ lớn ×1,15 và `prefers-reduced-motion`.
- **Feature `safety` (`src/lib/features/safety/`)**:
  - Contract `ActionTypeOption`, `TargetOption`, `ProductOption`, `DoseChange`, `WeatherAdvice`, `RuleCheckItem`, `AlternativePlan`, `SafetyWindowData`, `FoodSafetyItem`, `PreHarvestResult`, `ActionCheckVerdict`, `HarvestFormValue`, `SymptomQuestion`/`SymptomAnswers`, `ExtensionContact` tại `types.ts`; copy tiếng Việt tại `constants.ts`; export qua gateway `index.ts`.
  - Kiểm tra trước hành động: `ActionCheckWizard` (4 bước, bindable controlled props), `ActionTypePicker`, `TargetPicker` (tìm kiếm), `ProductPicker` (kho/chụp nhãn/tìm kiếm), `DoseInput` (cảnh báo đúng/cao/thấp ngay khi nhập, dùng lại `NumberUnitInput`), `WeatherWindowAdvice`; dùng lại `TimeSlotPicker` + `DateTimePicker` của kit, không dựng bản sao.
  - Kết luận & lý do: `VerdictCard` (base kit) mở rộng backward-compatible với `level: 'A'|'B'|'C'`, CTA phụ, disclaimer, disabled/loading; `RuleCheckList` (mã lý do + hướng khắc phục); `AlternativePlanList` (ưu tiên phương án không hóa chất khi mức C); `DisclaimerNote`. Mọi kết luận A/B/C do props Rule Engine truyền vào, component không tự tính/trung bình.
  - Cửa sổ an toàn & an toàn thực phẩm: `SafetyWindowCard`, `SafetyWindowDetail` (dùng lại `CountdownRing`; hoạt chất/liều/ngày giờ dùng cuối/ngày an toàn sớm nhất, tách người lớn/nhóm nhạy cảm, nhắc hết cách ly, giải thích rửa/nấu không loại bỏ hết tồn dư), `SafetyStatusBadge` (4 mức An toàn/Chờ đủ ngày/Cần chú ý/Không được dùng, luôn chữ + icon), `FoodSafetyOverview`, `FoodSafetyItemRow`.
  - Trước thu hoạch & thu hoạch: `PreHarvestCheckFlow` (An toàn/Cần chú ý/Chưa nên, CTA hái cho người lớn/nhắc ngày an toàn, disclaimer bắt buộc), `SensitiveGroupNotice`, `DataCompletenessMeter`, `HarvestForm` (sản lượng/đơn vị, ngày giờ, ảnh, chất lượng Kém/Tạm/Khá/Tốt/Rất tốt, mục đích Gia đình/Bán/Biếu, thu liên tục trứng/sữa, syncState/offline).
  - Cảnh báo đỏ nghi dịch: `RedAlertBanner`, `RedAlertSheet` (cách ly/không bán/giết mổ/xử lý xác/gọi thú y; không hiển thị phác đồ điều trị), `StructuredSymptomQuestionnaire`, `ExtensionContactCard`.
  - Tất cả component pure/controlled (props typed + callback, không fetch API, không tự tính A/B/C), không dùng native control/picker ngoài kit, hỗ trợ touch ≥44px, CTA chính 52px, focus-visible, chữ lớn ×1,15, `prefers-reduced-motion`; ẩn/disable nút khi callback không được truyền.
- **Feature `farm` (`src/lib/features/farm/`)**:
  - Contract `FarmSummaryData`, `WeatherAlertData`, `UtilityShortcut`/`UtilityGroup`, `TodayTask`, `HarvestUpcomingItem`, `ProductionUnitData`, `CropDetailData`, `GrowthStage`, `LogEntry`/`LogSource`/`LogAdjustmentValue`/`QuickLogOption`, `ReminderData`/`ReminderFormValue`/`RescheduleProposal`, `CareTemplateData`/`TemplateTask`, `WeeklyHealthData`, `WeatherPanelData`/`SeasonalityData`, `HerdData`/`HerdMovementValue`/`WeightSampleValue`/`FeedPlanData`/`VaccinationItem`/`VaccinationRecordValue`/`EggCollectionValue` tại `types.ts`; copy tiếng Việt tại `constants.ts`; export qua gateway `index.ts`. Tất cả pure/controlled: nhận dữ liệu đã chuẩn hóa qua props + callback, không gọi API, không tự tính kết luận an toàn/A-B-C, không tự dời lịch và không tự đồng bộ.
  - Trang trại & tiện ích: `FarmSummaryCard` (tên, mô tả, điểm sức khỏe qua `HealthScoreGauge` base, thời tiết, số cây/con/ao, chip lĩnh vực khi ≥2 lĩnh vực, biến thể chưa khai báo + loading/error/empty), `WeatherAlertBanner` (4 tone, việc nên làm, CTA xem chi tiết/đóng, loading/error/empty), `UtilityShortcutGrid` (lưới tối đa 11 ô + ô “Tất cả”, lọc theo nhóm; **không** kéo-thả — để R2), `UtilityLibrarySheet` (bottom sheet chia nhóm, tìm kiếm, loading/error/empty).
  - Việc hôm nay & sắp thu hoạch: `TodayTaskList` + `TaskItem` (check 48px cho việc thường; việc bón/phun/dùng thuốc/tiêm có **“Kiểm tra với AI”** và không có check ghi thẳng nhật ký; trạng thái done/skipped/overdue, giờ đã làm, sync pending/failed, offline), `HarvestUpcomingList` + `HarvestUpcomingRow` (gộp rau/đàn/ao/trứng/cá; `SafetyStatusBadge` 4 mức; tối đa 2 chỉ số chính + ngày an toàn).
  - Đơn vị sản xuất: `ProductionUnitCard` (biến thể cây/đàn/ao, tuổi, sức khỏe, giai đoạn, việc tiếp theo + loading/error/empty), `CropDetailHeader` (chi tiết cây, nút quay lại/sửa, mốc ngày, giai đoạn, điểm sức khỏe, việc tiếp theo), `GrowthStageBar` (các giai đoạn, `aria-current="step"`, ngày bắt đầu–kết thúc, loading/empty).
  - Nhật ký (append/điều chỉnh, không xóa cứng): `LogEntryRow` (nguồn auto/voice/manual, ảnh, chi phí, cờ “AI đã kiểm tra”/“Thực hiện dù cảnh báo”, sync pending/failed, badge “Bản điều chỉnh” + lý do; không có nút xóa), `LogTimeline` (nhóm theo ngày, offline/loading/error/empty), `LogFilterBar` (tìm kiếm + chip loại + chip nguồn, đếm kết quả, xóa bộ lọc), `LogAdjustmentSheet` (giữ bản gốc, bắt buộc giá trị/lý do, saving/error/empty), `QuickLogSheet` (việc thường gọi `onselect`; việc phụ thuộc AI chỉ gọi `onCheckWithAi`, không gọi `onselect`; nút nói/gõ tay, offline/loading/error/empty).
  - Nhắc việc, quy trình & tóm tắt tuần: `ReminderCard` (theo quy trình/tự do, lặp lại, giờ, tự bỏ qua khi mưa, done/skipped_rain/overdue/disabled; việc AI chỉ có “Kiểm tra với AI”), `ReminderForm` (custom validation việc + giờ HH:MM, lặp lại, tự bỏ qua khi mưa, nhắc cả nhà; `novalidate` để dùng lỗi của kit), `WeatherRescheduleCard` (chỉ **đề xuất** dời lịch; lịch cũ giữ nguyên đến khi người dùng bấm “Dời sang …” hoặc “Giữ lịch cũ”; accepted/kept/expired/loading/error/empty), `CareTemplateCard` (nguồn/người duyệt/ngày duyệt, trạng thái duyệt, CTA xem/áp dụng), `TemplateTimeline` (mốc “Ngày N sau trồng”, việc AI chỉ có kiểm tra với AI), `WeeklyHealthSummary` (tóm tắt vài dòng + điểm sức khỏe + “Nghe đọc” chỉ khi người dùng bấm; loading/error/empty).
  - Thời tiết & thời vụ: `WeatherPanel` (dự báo theo xã 24h/7 ngày, dòng hiện tại, cảnh báo dùng lại `WeatherAlertBanner`, biểu đồ mưa bằng `BarChart` nạp động `import()`, khung giờ phun, offline/stale/loading/error/empty), `SeasonalityPanel` (chọn tháng, tháng hiện tại, cây trồng/chăn nuôi/thủy sản/ghi chú, loading/error/empty/disabled).
  - Sổ đàn gà: `HerdCard` (số con theo đơn vị, cơ cấu, tuổi, cân nặng TB, trứng/ngày, thức ăn/ngày, tồn kho, ngưng thuốc dùng `SafetyStatusBadge`), `HerdMovementSheet` (biến động theo sự kiện có ngày; **không** sửa trực tiếp tổng đàn; xem trước tồn đàn; người ghi, ghi chú, ảnh; error/offline/saving), `WeightSampleForm` (số con + cân nặng TB quy đổi kg/g, ngày giờ, cảnh báo thiếu dữ liệu; `novalidate`), `FeedPlanCard` (loại cám, lượng/ngày, tồn kho, ngày đủ dùng, bữa ăn, trạng thái ok/low/out/empty), `VaccinationTimeline` (trạng thái done/due/upcoming/overdue/skipped, mốc ngày, nguồn tham khảo, “Kiểm tra trước khi tiêm” + “Ghi nhận đã tiêm”), `VaccinationRecordSheet` (tiền điền từ mốc, validate tên + ngày giờ, error/offline/saving), `EggCollectionEntry` (số trứng + ngày giờ; khi trạng thái an toàn từ parent là `forbidden`/`waiting` gắn cờ “Không nên dùng”/gợi ý loại bỏ và phát `flaggedForDiscard`, không tự suy đoán an toàn).
  - **Gallery**: `ComponentGallery` trong `features/design-system/components/component-gallery.svelte` được nạp động ở cuối `/design-system` để trưng bày component base, capture, assistant, nhóm camera, safety, farm và nhóm 6 (onboarding, hồ sơ, thông báo, PWA/offline), kèm khối trạng thái lỗi/disabled và demo tương tác `CaptureConversationDemo` (hội thoại 0-text mẫu); dữ liệu mẫu, không ghi dữ liệu thật. Phần gallery và camera/chẩn đoán/đọc nhãn/safety/farm (`component-gallery.svelte`, `component-gallery-camera.svelte` + `camera-diagnosis-demo.svelte`, `label-reading-demo.svelte`, `component-gallery-safety.svelte` + `safety-demo.svelte`, `component-gallery-farm.svelte` + `farm-demo.svelte` + `farm-samples.ts`) được nạp động bằng `import()` để giữ bundle đầu `/design-system` trong ngân sách ≤150 KB gzip.
- **Feature `onboarding` mở rộng (nhóm 6)**:
  - Thêm contract `ProductionDomain`, `ProductionTypeOption`, `SpeciesOption`, `CropDetailValue`, `HerdDetailValue`, `PondDetailValue`, `ProductionUnitDraft`, `CompleteSummaryItem`/`CompleteTaskItem`, `OnboardingCarouselSlide`, `GpsState`, `StartChoiceValue` tại `types.ts`; copy tiếng Việt tại `constants.ts`; helper `roundCoordinate`/`formatCoordinate` (làm tròn GPS 2 chữ số thập phân) tại `geo.ts`; export qua gateway `index.ts`.
  - Component: `OnboardingCarousel` (dùng lại `CarouselDots`/`Button`), `PhoneLoginForm` (compose `PhoneField` + `OtpInput` + `ResendTimer`, không dựng lại base), `StartChoiceCard`, `LocationPicker` (chỉ Tỉnh/Xã + GPS làm tròn, không Quận/Huyện, trạng thái GPS idle/requesting/granted/denied/error/unsupported + ghi đè vùng cấp xã), `ProductionTypeSelector` (multi, tự gợi ý chế độ VAC), `SpeciesPicker` (tìm kiếm, chọn chip, ảnh AI, tên khác, bỏ qua), `CropDetailForm`/`HerdDetailForm`/`PondDetailForm` + `ProductionDetailForm` (form điều kiện theo cây/đàn/ao, ao tự tính thể tích ước tính), `GoalSelector`, `SensitiveGroupSelector`, `OnboardingCompleteCard`.
  - Tất cả pure/controlled, props typed + callback, không fetch API/commit; không native control ngoài kit; touch ≥44px, CTA chính 52px, focus-visible, chữ lớn ×1,15, `prefers-reduced-motion`.
- **Feature `profile` mở rộng (nhóm 6)**:
  - Contract `HouseholdMember`, `MemberFormValue`, `NotificationPreferences` tại `types.ts`; copy `profileComponentsCopy` tại `constants.ts`; export qua gateway.
  - `ProfileHeader` (avatar, vai trò, vị trí, SĐT che, loading), `HouseholdMemberList` (thành viên, nhóm cần chú ý, xác nhận xóa, không cho xóa chủ hộ, loading/error/empty), `MemberForm` (bottom sheet, validate tên/quan hệ/năm sinh, vai trò, nhóm cần chú ý, xóa khi sửa), `NotificationSettings` (bật tổng, thời tiết, lịch, cộng đồng, kết quả AI; cảnh báo an toàn luôn bật/khóa), `TextScaleSetting` (×1,15 + xem trước), `PrivacyDataSection` (chỉ lưu Tỉnh/Xã + tọa độ làm tròn, ẩn PII trên QR, xuất dữ liệu, xác nhận xóa vĩnh viễn). Dùng lại base `SettingRow`, `Switch`, `Avatar`, `ConfirmDialog`, `BottomSheet`.
- **Feature `notifications` mở rộng (nhóm 6)**:
  - Contract `NotificationTabOption`, `MorningDigestItem`, `NotificationPermissionState` tại `types.ts`; copy `notificationComponentsCopy`/`quietHoursHourOptions` tại `constants.ts`; model giữ `NotificationEntry` (tên cũ `NotificationItem` type được thay để nhường tên component `NotificationItem`); export qua gateway.
  - `NotificationCenter` (tabs, đọc hết/xóa tất cả, loading/error/retry/empty/offline/disabled), `NotificationFilterTabs`, `NotificationItem` (component; mở/đánh dấu đã đọc, disable khi thiếu callback), `MorningDigestCard` (gom việc buổi sáng, badge ưu tiên an toàn, nghe đọc/đã xem/xem tất cả), `QuietHoursSetting` (giờ yên lặng bằng `SelectCombobox` 30 phút, không native time, chặn trùng giờ, cảnh báo an toàn vẫn gửi), `NotificationPermissionPrompt` (default/granted/denied/unsupported, loading/error).
- **Feature `pwa` (`src/lib/features/pwa/`) (nhóm 6)**:
  - Feature mới, contract `SyncQueueEntry`, `SyncEntryKind`, `SyncEntryStatus` tại `types.ts`; copy `pwaComponentsCopy` tại `constants.ts`; export qua gateway `index.ts` (kèm re-export `VoiceMicFab` từ feature `capture`, không tạo bản sao).
  - `OfflineBanner` (offline/pending/last synced/retry/mở hàng đợi), `SyncQueueSheet` (trạng thái pending/syncing/failed/synced, retry/bỏ mục/đồng bộ tất cả, chặn khi offline, loading/error/empty), `InstallAppCard`/`InstallAppSheet` (canInstall/iOS/installed/standalone, hướng dẫn thủ công), `UpdateAvailableBanner` (cập nhật/đang cập nhật/đóng), `ContextBanner` (ngữ cảnh tư vấn, đổi/đóng).
- **Gallery & E2E nhóm 6**: `component-gallery-pwa.svelte` + `pwa-demo.svelte` + `pwa-samples.ts` nạp động trong `component-gallery.svelte` (có `:catch` + nút thử lại cho mọi import động); demo onboarding 5 bước + OTP + PWA/offline + trạng thái lỗi/loading. E2E `tests/e2e/onboarding-pwa.spec.ts` kiểm tra luồng onboarding chính (Tỉnh/Xã + GPS làm tròn → loại hình → loài → chi tiết cây/đàn → mục tiêu/người cần chú ý → hoàn tất), OTP mẫu, hàng đợi offline và cài ứng dụng; unit test `onboarding/__test__/OnboardingComponents.test.ts`, `OnboardingDetails.test.ts`, `profile/__test__/ProfileComponents.test.ts`, `notifications/__test__/NotificationComponents.test.ts`, `pwa/__test__/PwaComponents.test.ts`.
- **Quy ước cho component domain mới**: nhận dữ liệu qua props typed + callback (`onConfirm`, `onEdit`, `onChoose`, `onRetry`, `onFeedback`), không tự gọi API/commit/tính A/B/C; trạng thái offline/loading/error/empty do parent truyền vào hoặc quản lý ở lớp feature; unit test đặt trong `__test__/` cạnh component.

## 3. Best practices SvelteKit áp dụng cho dự án

### 3.1. Định tuyến & điều hướng

- Route chỉ khai báo trong `src/routes`; tên file theo chuẩn `+page.svelte`, `+layout.svelte`, `+layout.ts`, `+error.svelte`, `+server.ts`; file/thư mục nội bộ của route dùng tiền tố `_` hoặc đặt ngoài `routes`.
- Dùng `resolve()` từ `$app/paths` cho đường dẫn nội bộ và `asset()` cho asset trong `static/`, không hard-code đường dẫn.
- Điều hướng trang bằng thẻ `<a>` thật (dùng `ButtonLink` trong UI kit cho CTA), **không** dùng `button + goto` để điều hướng: `<a>` có semantics link, mở tab mới và kích hoạt preload của SvelteKit. Dùng `goto()` chỉ cho điều hướng programmatic sau hành động.
- Dùng API `$app/navigation` (`onNavigate`, `afterNavigate`, `goto`, `preloadData`, `preloadCode`), `$app/state` (`page`, `navigating`, `updated`) và `$app/env` (`dev`, `browser`, `building`) — không dùng `$app/stores` hay `$app/environment` cũ, không dùng `import.meta.env` cho code SvelteKit.
- Preload mobile: `data-sveltekit-preload-code="viewport"` + `data-sveltekit-preload-data="tap"` trong `app.html`; giữ app shell `+layout` không remount để chuyển màn mượt.
- Dữ liệu route đi qua `load` (`+page.ts` / `+layout.ts`) hoặc query client; không fetch trong `onMount` của layout dùng chung. Chưa có backend riêng trên frontend nên không thêm `+server.ts`; API gọi qua lớp `queries.ts` của feature.
- Điều hướng cùng trang (hash/query) không chạy View Transition.

### 3.1.1. Phạm vi UI MVP AI-first

- 3 mục điều hướng chính: Trang chủ (`/home`), Hỏi AI (`/voice`), Hồ sơ sản xuất (`/farm`); `BottomNav` cố định 3 mục, mục Hồ sơ sản xuất active cả route con `/farm/*`. `/farm` là Hồ sơ sản xuất canonical **kiêm hub tài khoản/cài đặt** (`Thông tin cá nhân` → `/profile/info`, `Cài đặt` → `/profile/settings`, `Hỗ trợ` → `/profile/support`, `Đăng xuất`); `/profile/+page.ts` redirect 307 → `/farm`, không còn dashboard sản xuất trùng.
- Home 3 khu vực AI-first: Thời tiết (`weatherQueryOptions` gọi ngay theo vị trí GPS đã lưu hoặc tỉnh/xã hộ, không chờ GPS; khi GPS trả kết quả thì đổi key cache theo tọa độ đã làm tròn 2 chữ số thập phân; stale 15 phút + refetch 1 giờ + cache đọc bền vững 2 giờ, không cache response `available=false`, refetch bỏ qua cache tươi; Home và `/weather` dùng chung cache; link “Xem 7 ngày” → `/weather`), Nhắc chăm sóc (`careTodayQueryOptions` nhóm Hôm nay/Ngày mai/Quá hạn, task detail `/farm?taskId=<id>`, complete/skip/reschedule có idempotency key + outbox `care_task`), AI entry (gõ → `/voice?q=<encoded>&field=`, mic → `/voice`, quét ảnh → `/capture?field=`, 3 lĩnh vực Trồng trọt/Chăn nuôi/Thủy sản, lịch sử `/voice?history=1` và `/history`). Home không còn khối scan mock/ảnh `mock/scan-*` hay gọi AI trực tiếp.
- Route legacy/redirect: `/ai` → `/voice${search}`, `/answer` → `/voice${search}`, `/result` → `/voice`, `/profile` → `/farm` (307); `/setup` và `/diagnosis` đã xoá (404 — `tests/e2e/offline/pwa.spec.ts` và `tests/e2e/ai/diagnosis-canonical.spec.ts` khẳng định). Không còn mock AI hay `features/voice/{mock-ai,setup-profile}`; `/voice` dùng `VoiceAssistantScreen` + Capture/Advisory thật.
- `/profile/info` đọc dữ liệu thật từ session/`refreshHousehold()` (`GET /households/me`, chỉ chủ hộ), hiển thị họ tên, tài khoản, vị trí, mục tiêu và nhóm cần chú ý; CTA “Nói để sửa thông tin” điều hướng `/ai?q=<encoded>` (`profileRoutes.ai='/ai'`, redirect 307 sang `/voice?q=` — không còn đường mock `/voice` cho hồ sơ), kèm form sửa thủ công fallback mở/đóng được, gọi `PATCH /households/me` (họ tên trim 1–160, cặp tỉnh/xã từ `locationCatalog`, mục tiêu/nhóm cần chú ý dùng chung enum/parser `kernel/household-profile`), sau lưu gọi `refreshHousehold()` + toast; lỗi server map tiếng Việt trong `personalInfoCopy.errors.server` (gồm `INVALID_HOUSEHOLD_GOAL`, `INVALID_SENSITIVE_GROUP`), a11y label/aria-invalid/aria-describedby/focus.
- Không còn route/màn tĩnh `/expert`, `/community`; Home không còn link Expert/Community, mục Tin tức hay bottom-nav cũ. Các màn thật: `/farm` (Hồ sơ sản xuất canonical, 5 khối Vườn/Chăm sóc/Kế hoạch/Sức khỏe/An toàn + tiện ích tài khoản, `?taskId=` highlight, back về `/home`), `/weather` (7 ngày), `/notifications`, `/voice` (`VoiceAssistantScreen`), `/capture` (`CaptureScreen` quét ảnh thật; chỉ đọc `?field=`/`?scan=`; `?case=` mount `DiagnosisScreen`/`DiagnosisDashboard` xem kết quả, khi đó `?unitId=`/`?speciesId=` chỉ có hiệu lực cùng `?case=`), `/history` (`HistoryScreen` lọc 3 nhóm từ API thật), `/profile/info`, `/profile/settings`, `/profile/support`, `/login`, `/register`, `/design-system`. `MockHistoryScreen`/`MockCaptureScreen`/`MockHomeScreen`/`MockProfileScreen` không còn được render; `/diagnosis` đã gỡ; `/voice?capture=1` mở photo sheet chẩn đoán ngay trong hội thoại, không redirect.
- `/design-system` giữ component gallery; onboarding 5 bước/OTP và các component nhóm 6 vẫn ở gallery làm fallback UI, không nối vào luồng chạy.
- E2E: `tests/e2e/offline/pwa.spec.ts` kiểm tra meta/manifest/SW, `/setup` đã xoá (404), `/profile` không còn link chết tới expert/community/setup; `tests/e2e/account/profile.spec.ts` (CTA `/profile/info` → `/ai?q=` → `/voice?q=`, form sửa thủ công + validation + `PATCH /households/me`), `tests/e2e/home/*.spec.ts`, `tests/e2e/ai/ai-center.spec.ts` kiểm tra hội thoại sửa hồ sơ từ `/profile/info` → thẻ diff → xác nhận → `/profile/info` + `GET /households/me` cập nhật, `tests/e2e/ai/ai-center-diagnosis.spec.ts`, `tests/e2e/ai/diagnosis-canonical.spec.ts` (`/diagnosis` 404, `/capture?case=` xem kết quả), `tests/e2e/offline/*.spec.ts`, `tests/e2e/ai/voice.spec.ts`, `tests/e2e/ai/assistant-advisory.spec.ts`.

### 3.2. Chế độ app & build

- App là **SPA tĩnh**: `src/routes/+layout.ts` đặt `export const ssr = false; export const prerender = false;`; `@sveltejs/adapter-static` fallback `200.html` (không dùng `index.html` để tránh xung đột với prerender theo SvelteKit docs) để PWA/service worker phục vụ mọi route.
- Cấu hình SvelteKit 3 nằm trong `vite.config.ts` qua `sveltekit(config)` / `withPwa(config, options)` (không cần `svelte.config.js`).
- Chỉ dùng `static/` cho asset phát hành nguyên trạng (icon, font, robots); asset xử lý bởi Vite import từ `src`.
- Không truy cập `window`/`document` ở top-level module; luôn guard `typeof window !== 'undefined'` hoặc đặt trong hook/onMount để giữ code SSR-safe nếu sau này bật SSR.
- Biến môi trường public tương lai dùng cơ chế env của SvelteKit (`src/env.ts` + `$app/env/public`); không đưa secret vào bundle client.

### 3.3. Svelte 5 & TypeScript

- Dùng Svelte 5 **runes** (`$state`, `$derived`, `$props`) — đã bật trong `vite.config.ts`.
- Dùng `./$types` cho `LayoutProps`/`PageProps`; giữ TypeScript strict trong `tsconfig.json`.
- `pnpm check` (`svelte-kit sync && svelte-check`) là cổng type bắt buộc; `pnpm check:structure` giữ quy chuẩn thư mục.
- UI truy cập dữ liệu qua `#lib/...`; không dùng `$lib` (SvelteKit 3 yêu cầu `#lib`).

### 3.4. Hook, PWA & tiện ích toàn cục

- Khởi tạo browser-side một lần nằm ở `src/hooks.client.ts` (`export function init(): void`): install manager, web-vitals; không `await` trong `init` để không trễ hydration.
- `virtual:pwa-register` chỉ import động trong nhánh production (`if (dev) return`) và gọi nền (không await) vì module chỉ có ở bản build production; không đăng ký SW trong dev.
- PWA dùng `@vite-pwa/sveltekit` với `registerType: 'autoUpdate'`, `injectRegister: false`; manifest và icon đặt trong `static/`. Service worker được kiểm tra bản mới sau mỗi điều hướng client bằng `afterNavigate` → `registration.update()` trong root layout (theo SvelteKit docs).
- Trang lỗi: `src/routes/+error.svelte` cho lỗi route/404 (dùng `page` từ `$app/state`), `src/error.html` làm fallback tĩnh.

### 3.5. UI & accessibility

- Không dùng native `<input>`, `<textarea>`, `<select>` ngoài `src/lib/components/` (UI kit). Trong feature/kernel/routes dùng `Button`, `TextField`, `SearchField`, `Chip`, `BottomSheet`, `ConfirmDialog`… từ `#lib/components`.
- Không dùng native picker (`type="date|time|datetime-local|month|week"`); bổ sung component kit tương ứng khi cần.
- Màu, chữ, bo góc, bóng, chuyển động lấy từ `packages/pwa/DESIGN.md` → `src/lib/styles/tokens.css`. Không thêm token/màu trong component.
- Giữ semantic HTML, focus visible, vùng chạm ≥44px, không bỏ qua `prefers-reduced-motion`.
- Mỗi trang có `<title>` và `<meta name="description">` riêng trong `<svelte:head>`; `app.html` có `lang="vi"`.

### 3.6. Phiên đăng nhập, cookie & CSRF

- Access token chỉ giữ trong memory (`src/lib/kernel/api/token-store.ts`); refresh token nằm trong cookie `HttpOnly; Secure (COOKIE_SECURE, mặc định true); SameSite=Lax; Path=/api/v1/auth`; không lưu token vào localStorage/sessionStorage/IndexedDB.
- `POST /auth/refresh` và `POST /auth/logout` dùng double-submit CSRF: cookie `ng_csrf_token` (không HttpOnly, `SameSite=Lax`, `Path=/`) + header `X-CSRF-Token`; thiếu/sai trả 403 `CSRF_TOKEN_MISSING`/`CSRF_TOKEN_INVALID`. Refresh token bị xoay bằng CAS theo hash cũ nên hai refresh đồng thời chỉ một request thành công.
- Login/register/refresh trả `csrfToken` trong JSON và giữ trong memory (`src/lib/kernel/api/csrf.ts`), nên client không bắt buộc đọc được `document.cookie` ở subdomain khác. Nếu token thiếu/sai, client gọi `GET /auth/csrf` (server đọc cookie hiện tại) rồi thử lại refresh/logout một lần; token không ghi vào localStorage/sessionStorage/IndexedDB.
- Refresh và logout dùng single-flight + Web Locks (`nomogreen-auth-refresh`) để các request/tab đồng thời không xoay cùng một refresh token. Chỉ `401` từ refresh mới kết thúc phiên; 403 CSRF, 429/5xx hay lỗi mạng giữ session cache và cho phép thử lại.
- Khi mở app (kể cả `start_url` `/`), root layout gọi `restoreSession()` → `POST /auth/refresh` dựa cookie; hợp lệ thì `/` redirect `/home`, lỗi mạng được phép thử lại, 401 là hết phiên.
- **PWA và API phải cùng site** (cùng domain, khác port/subdomain vẫn được) để browser gửi cookie `SameSite=Lax`. Nếu API khác subdomain production, đặt `Domain` cấp cha dùng chung (`COOKIE_DOMAIN`, HTTPS + `COOKIE_SECURE=true`) hoặc reverse proxy API cùng origin; nếu API khác site hoàn toàn, cookie refresh sẽ không được gửi (`SameSite=Lax`).
- Cài đặt local (`largeText`, vùng giọng…) lưu theo scope `householdId` để tài khoản khác nhau trên cùng thiết bị không dùng chung.

## 4. Chuyển màn native-like

Chuyển màn được xử lý tập trung tại `src/lib/kernel/navigation/`:

- `route-transitions.ts`: `noteNavigationDirection` gắn vào `onNavigate` của SvelteKit trong `src/routes/+layout.svelte` để chốt hướng (`forward|back`, hoặc `null` khi đổi tab menu, shallow hoặc cùng địa chỉ). Sau khi route commit, `afterNavigate` gọi `animateScreen` để chạy Web Animations API trên wrapper `.app-screen` (màn mới trượt vào 32 px kèm mờ dần 0.5 → 1 trong 320 ms; back trượt từ bên trái). Không dùng View Transitions API vì chụp cả trạng thái đang tải và gây lệch/giật compositing trên iOS.
- Quy ước:
  - Link, `goto`, form → forward; browser/hardware back (`popstate`, `delta < 0`) → back.
  - Điều hướng cùng địa chỉ (`?view=` khác thì vẫn chạy) và shallow navigation không chạy animation.
  - Trình duyệt không có `Element.animate` hoặc `prefers-reduced-motion: reduce` → chuyển trang tức thời, không animation, vẫn giữ điều hướng bình thường.
  - `app.html` đặt `data-sveltekit-preload-code="viewport"` và `data-sveltekit-preload-data="tap"` để tải code sớm theo viewport, data ngay khi chạm, giảm thời gian chờ trước khi chuyển màn.
  - App shell (`+layout`) và các phần dùng chung phải giữ nguyên giữa các route; không tự viết animation chuyển trang trong từng feature, không dùng `prefers-reduced-motion` khác đi.

## 5. Kiểm thử

- Unit test nằm trong `src/lib/**/__test__/*.test.ts` (Vitest + jsdom).
- E2E nằm trong `tests/e2e/*.spec.ts` (Playwright, mobile viewport 390×844).
- Test liên quan chuyển màn: `src/lib/kernel/navigation/__test__/route-transitions.test.ts` và `tests/e2e/route-transitions.spec.ts`.
- Test best practices PWA: `tests/e2e/offline/pwa.spec.ts` kiểm tra meta/manifest/SW, trang lỗi 404 (`+error.svelte`), cập nhật SW sau điều hướng client, `/setup` 404 và việc không còn lối chính tới expert/community/mock; `src/lib/components/__test__/ButtonLink.test.ts` kiểm tra CTA dùng `<a>`.
- Test bộ component mới: `src/lib/components/__test__/NumberUnitInput.test.ts`, `SelectCombobox.test.ts`, `FormControls.test.ts`; `src/lib/features/capture/__test__/DraftConfirmationCard.test.ts`, `DraftEditSheet.test.ts`, `OptionChipGroup.test.ts`, `AssistantQuestionBubble.test.ts`, `VoiceCaptureSheet.test.ts`, `CaptureStatusBanner.test.ts`; `src/lib/features/assistant/__test__/AiAnswerCard.test.ts`; nhóm camera: `src/lib/features/camera/__test__/CameraCaptureOverlay.test.ts`, `PhotoAnalysis.test.ts`, `DiagnosisResultCard.test.ts`, `PlantIdentificationCard.test.ts`, `LabelResultCard.test.ts`, `LabelEditSheet.test.ts` (bao gồm quyền camera denied/error, lỗi mạng → lưu hàng đợi, thứ tự IPM không bịa hoạt chất/liều, nhãn không đọc rõ/không có CSDL tối đa mức B và không kết luận An toàn).
- E2E hội thoại 0-text: `tests/e2e/farm/capture-conversation.spec.ts` kiểm tra luồng câu nói → hỏi thiếu slot → thẻ xác nhận → lưu (không lưu trước khi xác nhận); `tests/e2e/ai/voice.spec.ts` kiểm tra mic thật → `POST /speech/asr/upload` → Capture draft và `tests/e2e/ai/assistant-advisory.spec.ts` kiểm tra Advisory + `POST /speech/tts` + phát audio trên màn trả lời và lịch sử hội thoại.
- Unit outbox/offline: `src/lib/offline/__test__/outbox.test.ts` kiểm tra dedupe, drain offline, lỗi mạng giữ pending, 4xx → failed, retry cùng key, drain tuần tự, confirm offline → online commit đúng 1 lần và ảnh chẩn đoán retry không nhân bản. E2E offline: `tests/e2e/offline-outbox.spec.ts` dùng `context.setOffline(true/false)` với backend thật để kiểm tra nhập chữ và xác nhận offline không commit, tự đồng bộ đúng 1 bản ghi khi mở mạng, reload không nhân bản.
- E2E nhóm camera: `tests/e2e/camera-diagnosis-label.spec.ts` kiểm tra chẩn đoán ảnh → xem lại ảnh → phân tích → kết quả IPM, và đọc nhãn → sửa tay → nhãn không đọc rõ/không có CSDL tối đa mức B.
- E2E nhóm 4 (kiểm tra trước hành động & an toàn thực phẩm): `tests/e2e/action-safety.spec.ts` kiểm tra đọc nhãn → kiểm tra trước phun → verdict A → ghi nhật ký → đếm ngược cách ly, verdict B/C (mưa/liều cao, ưu tiên phương án không hóa chất), kiểm tra trước thu hoạch An toàn/Cần chú ý/Chưa nên + ghi nhận thu hoạch, và cảnh báo đỏ nghi dịch trước phân tích ảnh (không hiển thị phác đồ điều trị). Unit test nhóm 4 nằm ở `src/lib/features/safety/__test__/` (`DoseInput`, `SafetyWindow`, `RedAlert`, `ActionCheckWizard`, `PreHarvestAndHarvest`, `Pickers`) và `src/lib/components/__test__/VerdictCard.test.ts`.
- E2E nhóm 5 (trang trại, nhật ký, lịch, thời tiết & chăn nuôi gà): `tests/e2e/farm-log-herd.spec.ts` kiểm tra việc bón/phun chỉ mở “Kiểm tra với AI” (không ghi thẳng nhật ký), check 48px cho việc thường, ghi nhanh (việc thường vào nhật ký, việc phun chuyển kiểm tra AI), lọc nhật ký và điều chỉnh giữ nguyên bản gốc; sổ đàn gà ghi biến động theo sự kiện (không sửa trực tiếp tổng đàn), cân mẫu, ghi nhận tiêm, cờ “Không nên dùng” cho trứng khi đang ngưng thuốc. Unit test nhóm 5 nằm ở `src/lib/features/farm/__test__/` (`FarmOverview`, `TodayAndHarvest`, `ProductionUnit`, `Journal`, `Schedule`, `WeatherAndSeasonality`, `Herd`) và `src/lib/components/__test__/HealthScoreGauge.test.ts`.
- Ngân sách bundle/lazy chunk: `pnpm --dir packages/pwa build` chạy `tools/check-pwa-bundle-budget.mjs` sau khi build, chặn mọi route >150 KB gzip và xác nhận `component-gallery-charts.svelte` là dynamic entry không nằm trong bundle đầu `/design-system`; `component-gallery-camera.svelte`, `component-gallery-safety.svelte`, `component-gallery-farm.svelte` và `component-gallery-pwa.svelte` cũng được nạp động theo cùng cách, kèm nhánh `:catch` + nút thử lại. Biểu đồ mưa trong `WeatherPanel` nạp `BarChart` bằng `import()`; `HealthScoreGauge` mở rộng backward-compatible thêm `source`/`size` cho thẻ trang trại, tuần và đơn vị sản xuất.
- Chạy kiểm tra:

```bash
cd packages/pwa
pnpm check:structure
pnpm check
pnpm lint
pnpm test:unit
pnpm build
pnpm test:e2e
```

## 6. Ngoại lệ có chủ đích

- `src/lib/features/design-system/` là workbench tài liệu Design System nội bộ; UI copy tham chiếu trong đó chưa tách hết ra `constants.ts`, nhưng mọi feature sản phẩm mới phải theo quy tắc `constants.ts`.
- Checker `tools/check-frontend-structure.mjs` kiểm tra layout SvelteKit (`routes`/`lib`), alias `#lib` chuẩn, gateway feature, test placement, boundary import, native control/picker và route composition. Quy tắc copy/đặt tên được review thủ công khi thêm feature.
