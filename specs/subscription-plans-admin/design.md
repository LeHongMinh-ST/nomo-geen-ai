# Tài liệu thiết kế: Gói thuê bao và trang admin

## Overview

**Purpose**: Thu phí theo gói và chặn dùng AI quá mức, để chi phí model luôn thấp hơn tiền gói.
**Users**: Nông hộ xem lượt và mua gói trong PWA; admin vận hành ở `/admin`.
**Impact**: Thêm hai module server (`billing`, `admin-access`), hai điểm trừ lượt, một trần AI chung và một nhóm route mới trong PWA.

### Goals

- Trừ đúng một lần cho mỗi lượt hỏi và lượt quét, kể cả khi gửi lại hoặc gọi đồng thời.
- Admin tự đổi giá, hạn mức và thêm gói.
- Tài khoản quản trị và biên tập không dùng chung bảng, phiên hay cookie với nông hộ.

### Non-Goals

- Thanh toán tự động, mã QR động, gói năm, dùng thử theo ngày, hạn mức riêng cho từng hộ.
- OTP, giới hạn đăng ký theo IP, chặn tạo nhiều tài khoản.
- Thông báo đẩy khi duyệt gói hoặc sắp hết hạn.
- Màn hình biên tập kiến thức, tin tức trong `/admin`: đợt này chỉ đổi cách đăng nhập và quyền của các API đó.
- Phân quyền chi tiết hơn hai vai trò `ADMIN` và `EDITOR`.
- Xoá cột `Account.role`: để lại cho đợt dọn sau, code mới không đọc cột này để cấp quyền.

## Architecture

### Existing Architecture Analysis

- Modular monolith NestJS, mỗi module có `domain`, `application`, `infrastructure`, `api`.
- Guard toàn cục theo thứ tự `ThrottlerGuard` → `JwtAuthGuard` → `RolesGuard`; `@Public()` bỏ qua `JwtAuthGuard`.
- PWA là SPA tĩnh, mỗi route là một chunk riêng.

### Architecture Pattern & Boundary Map

```mermaid
flowchart LR
  subgraph PWA
    F[Màn nông hộ] --> P[Gói của tôi]
    A["/admin"]
  end
  subgraph Server
    AS[assistant] --> AD[advisory]
    AD -->|consume, refund| Q[billing: QuotaService]
    DG[diagnosis] -->|consume, refund| Q
    BA[billing: API nông hộ] --> SU[billing: SubscriptionService]
    AA[billing: API admin] --> SU
    AA --> G[shared/auth: AdminAuthGuard]
    KN[knowledge, news, weather: API biên tập] --> G
    R[ai-gateway: ModelRouter] -->|đếm 24 giờ| L[(AiCallLog)]
    Q --> DB[(Plan, Subscription, UsageCharge)]
    SU --> DB
    G --> AU[(AdminUser, AdminSession)]
  end
  P --> BA
  A --> AA
```

**Architecture Integration**

- `billing` không phụ thuộc `advisory`, `assistant`, `diagnosis`. Chiều gọi chỉ đi vào `billing`.
- `admin-access` chỉ lo đăng nhập và phiên. `AdminAuthGuard` nằm ở `shared/auth` (module toàn cục) để mọi module dùng được.
- `QuotaService` được tiêm `@Optional()` vào `AdvisoryService` và `DiagnosisService` để bộ đo offline dựng service bằng tay vẫn chạy. Test wiring ở task R9-01 chứng minh `AppModule` luôn cung cấp nó.

### Technology Stack

| Layer    | Choice / Version                                            | Role in Feature     | Notes                   |
| -------- | ----------------------------------------------------------- | ------------------- | ----------------------- |
| Frontend | Svelte 5, SvelteKit 3, Tailwind 4, `@tanstack/svelte-query` | Màn gói và `/admin` | Không thêm thư viện     |
| Backend  | NestJS 12, Prisma 6, `@nestjs/jwt`, `bcrypt`                | Hai module mới      | Không thêm thư viện     |
| Data     | PostgreSQL 16                                               | 5 bảng mới          | `SELECT ... FOR UPDATE` |

## Canonical Contracts & Invariants

| Contract Area         | Canonical Decision                                                                                                                                                                                                                                                                           | Applies To                                 | Must Stay Consistent In           |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------- |
| Danh tính admin       | Bảng `AdminUser` (vai trò `ADMIN`, `EDITOR`), `AdminSession`. Vai trò luôn đọc từ DB, không tin vào token. JWT ký cùng `JWT_ACCESS_SECRET`, payload `{ sub, sessionId, typ: 'admin' }`. `AdminAuthGuard` kiểm `typ` và phiên trong `AdminSession`                                            | Route quản trị và biên tập                 | R0-01, R5-01, R5-02, R6-01, R7-01 |
| Đánh dấu route admin  | Chỉ dùng decorator `@AdminOnly(...roles)` = `@Public()` + `@UseGuards(AdminAuthGuard)`; không ghi vai trò thì chỉ `ADMIN` được vào. API nội dung dùng `@AdminOnly('ADMIN', 'EDITOR')`. Bỏ `@Roles` và `RolesGuard`. Không đặt `@Public()` rời trên controller admin, trừ bốn route đăng nhập | Controller admin, knowledge, news, weather | R5-01, R5-02, R6-01, R9-01        |
| Cookie admin          | `ng_admin_refresh` (`HttpOnly`, `Path=/api/v1/admin/auth`), `ng_admin_csrf` (`Path=/`), `SameSite=Lax`. Không bao giờ gắn `Domain`, kể cả khi có `COOKIE_DOMAIN`; PWA lấy CSRF từ phản hồi hoặc `/admin/auth/csrf`                                                                           | Server, PWA                                | R5-01, R7-01                      |
| Phiên admin           | Hết hạn sau 12 giờ không refresh và tối đa 7 ngày từ lúc đăng nhập. Refresh xoay vòng, giữ hash trước đó: dùng lại sau 10 giây thì thu hồi phiên; trong 10 giây (hai tab) thì chỉ cấp access token, không xoay thêm                                                                          | `AdminSession`                             | R5-01                             |
| Loại lượt             | Enum `UsageKind`: `QUESTION`, `SCAN`                                                                                                                                                                                                                                                         | Server, PWA                                | mọi task                          |
| Mã trừ lượt           | `UsageCharge` duy nhất theo `(kind, ref)`. `SCAN` dùng `caseId`. `QUESTION` dùng SHA-256 của `conversationId`, `clientMessageId` và nội dung câu hỏi; không có `clientMessageId` thì dùng UUID mới                                                                                           | `QuotaService`                             | R1-01, R2-01, R2-02               |
| Hoàn lượt hỏi         | Quyết một lần ở cuối lượt: đã trừ mà không nhánh nào đưa nội dung do model viết tới người dùng thì hoàn. Phần hiện dần đã gửi cũng tính là đã trả lời                                                                                                                                        | Lượt hỏi                                   | R2-01                             |
| Hoàn lượt quét        | `FAILED` và `NEEDS_RETAKE` đều hoàn, trong cùng transaction với việc đổi trạng thái ca                                                                                                                                                                                                       | Lượt quét                                  | R2-02                             |
| Gói mặc định          | Bản ghi có `code = 'FREE'`; giá 0, luôn `ACTIVE`; đếm trọn đời trên lượt có `subscriptionId = null`                                                                                                                                                                                          | `QuotaService`, admin                      | R0-01, R1-01, R6-01               |
| Kỳ                    | Mốc thứ k là `startsOn` cộng k tháng, tính từ `startsOn` gốc, kẹp về cuối tháng. Ngày theo giờ Việt Nam                                                                                                                                                                                      | `QuotaService`, `SubscriptionService`      | R1-01, R4-01, R6-01               |
| `expiresOn`           | Ngày cuối cùng còn dùng được (tính cả ngày đó)                                                                                                                                                                                                                                               | Server, PWA                                | R1-01, R4-02, R7-02               |
| Khoá thứ tự           | Mọi transaction của `billing` khoá `Household` trước, rồi mới đọc hay ghi `Subscription`, `UsageCharge`                                                                                                                                                                                      | `billing`                                  | R1-01, R4-01, R6-01               |
| Hết lượt              | Quét: HTTP 402, mã `QUOTA_EXCEEDED`, `details: { kind, used, limit, resetsOn }`. Hỏi: câu trả lời `FALLBACK` có `answer.quota` cùng cấu trúc                                                                                                                                                 | API, PWA                                   | R2-01, R2-02, R4-02               |
| Trần AI               | 200 lời gọi/24 giờ/hộ, trong đó tối đa 60 lời gọi nghe; tính cả lời gọi đang chạy; tệp nghe tối đa 2 MB. Mã `AI_DAILY_LIMIT`: HTTP 429 ở API trực tiếp, câu cố định trong trò chuyện                                                                                                         | `ModelRouterService`                       | R3-01, R4-02                      |
| Nội dung chuyển khoản | `NOMO` + 8 ký tự hex cuối của `householdId`, viết hoa                                                                                                                                                                                                                                        | Server                                     | R4-01, R6-01                      |
| Lưu giữ               | Không xoá `Subscription` và `UsageCharge` trong đợt này; hộ bị xoá thì hai bảng chặn xoá (`onDelete: Restrict`) với `Subscription`, xoá theo (`Cascade`) với `UsageCharge`                                                                                                                   | Schema                                     | R0-01                             |

## System Flows

### Hỏi AI

```mermaid
sequenceDiagram
  participant U as Nông hộ
  participant A as AssistantService
  participant D as AdvisoryService
  participant Q as QuotaService
  participant M as Model
  U->>A: gửi câu hỏi
  A->>D: generateAnswer(charge)
  D->>D: luật an toàn, tìm nguồn, bộ nhớ đệm
  alt đã có câu trả lời
    D-->>A: trả lời, không trừ lượt
  else cần model
    D->>Q: consume(QUESTION, charge.ref)
    alt hết lượt
      Q-->>D: EXCEEDED
      D-->>A: câu cố định + quota
    else còn lượt
      D->>M: generateAnswer
      D-->>A: câu trả lời, đánh dấu charge.answered
    end
  end
  A->>Q: settle(charge)
  Note over A,Q: hoàn nếu đã trừ mà không nhánh nào trả lời
```

Transaction trừ lượt đóng lại trước khi gọi model, nên không giữ khoá trong lúc chờ.

### Vòng đời thuê bao

```mermaid
stateDiagram-v2
  [*] --> PENDING: người dùng báo đã chuyển khoản
  [*] --> ACTIVE: admin gán trực tiếp
  PENDING --> ACTIVE: admin duyệt
  PENDING --> REJECTED: admin từ chối
  ACTIVE --> CANCELED: admin gỡ, đổi gói, hoặc mua lại khi đã hết lượt
```

"Hết hạn" không phải trạng thái: thuê bao `ACTIVE` có `expiresOn` trước hôm nay thì không còn hiệu lực. Không cần job chạy nền.

### Quy tắc bắt đầu thuê bao

Chạy trong transaction đã khoá dòng `Household`:

| Tình trạng hiện tại                                     | `startsOn`                                      | Việc kèm theo                                                                                                                         |
| ------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Hôm nay không có thuê bao nào còn hiệu lực              | Hôm nay                                         | —                                                                                                                                     |
| Đang dùng cùng gói, còn cả hai loại lượt                | Ngày sau `expiresOn` của thuê bao nối cuối cùng | —                                                                                                                                     |
| Đang dùng cùng gói, đã hết ít nhất một loại lượt của kỳ | Hôm nay                                         | Thuê bao cũ và các thuê bao nối sau chuyển `CANCELED`; số tháng trọn vẹn chưa tới của chúng cộng vào `carriedMonths` của thuê bao mới |
| Đang dùng gói khác                                      | Hôm nay                                         | Mọi thuê bao `ACTIVE` còn hạn chuyển `CANCELED`, không cộng tháng                                                                     |

`expiresOn` = (`startsOn` + `months` + `carriedMonths` tháng) − 1 ngày.

- "Hết lượt" chỉ xét hạn mức lớn hơn 0; hạn mức `0` hoặc `null` không tính.
- Ví dụ: gói 3 tháng từ 01/01, hết lượt ngày 12/01, mua thêm 1 tháng. Thuê bao mới bắt đầu 12/01 với 1 tháng mua và 2 tháng chuyển sang, hết hạn 11/04. Chỉ mất 13–31/01.
- Gỡ thuê bao đang dùng thì gỡ luôn các thuê bao nối sau. Vì vậy không có khoảng trống giữa hai kỳ.
- Cùng một hàm trả ngày bắt đầu dự kiến cho màn mua gói và màn gán gói.

## Requirements Traceability

| Requirement  | Summary                   | Components                              | Interfaces            | Tasks                      |
| ------------ | ------------------------- | --------------------------------------- | --------------------- | -------------------------- |
| 1.1–1.6      | Gói, hạn mức              | `Plan`, `QuotaService`                  | `snapshot`, `consume` | R0-01, R1-01               |
| 2.1–2.4, 2.8 | Lượt hỏi                  | `AdvisoryService`, `AssistantService`   | `answer.quota`        | R2-01                      |
| 2.5–2.7, 2.9 | Lượt quét                 | `DiagnosisService`, handler             | HTTP 402              | R2-02                      |
| 2.10         | Phần không bị chặn        | luồng nhật ký, an toàn                  | —                     | R2-01, R9-01               |
| 3.1–3.6      | Trần AI                   | `ModelRouterService`                    | HTTP 429              | R3-01                      |
| 4.1–4.9      | Mua gói                   | `BillingController`, màn "Gói của tôi"  | `/billing/*`          | R4-01, R4-02               |
| 5.1–5.8      | Danh tính admin           | `admin-access`, `AdminAuthGuard`        | `/admin/auth/*`       | R0-01, R5-01               |
| 5.9–5.11     | Chuyển tài khoản biên tập | knowledge, news, weather, seed          | route cũ, token mới   | R0-01, R5-02, R6-01        |
| 6.1–6.13     | Vận hành                  | `SubscriptionService`, controller admin | `/admin/*`            | R6-01, R7-02               |
| 7.1–7.7      | Giao diện admin           | kit admin, `AdminShell`                 | route `/admin`        | R7-01, R7-02               |
| 8.1–8.6      | Bảo mật                   | guard, `Subscription`                   | —                     | R4-01, R5-01, R6-01, R9-01 |
| 9.1–9.5      | Tin cậy                   | cấu hình, khoá, migration               | `QUOTA_ENFORCED`      | R0-01, R1-01, R9-01        |

## Components and Interfaces

| Component                | Layer                    | Intent                     | Req Coverage | Key Dependencies  | Contracts    |
| ------------------------ | ------------------------ | -------------------------- | ------------ | ----------------- | ------------ |
| `QuotaService`           | billing/application      | Trừ, hoàn, xem lượt        | 1, 2, 9      | Prisma (P0)       | Service      |
| `SubscriptionService`    | billing/application      | Yêu cầu, duyệt, gán, gỡ    | 4, 6         | Prisma (P0)       | Service      |
| `BillingController`      | billing/api              | API nông hộ                | 4, 8         | hai service trên  | API          |
| `AdminBillingController` | billing/api              | API admin                  | 6, 8         | `AdminOnly` (P0)  | API          |
| `AdminAuthService`       | admin-access/application | Đăng nhập, phiên           | 5, 8         | `JwtService` (P0) | Service, API |
| Trần AI                  | ai-gateway               | Chặn trên 200 lời gọi      | 3            | `AiCallLog` (P0)  | Service      |
| `features/billing`       | PWA                      | Gói của tôi, nút "Xem gói" | 4            | API nông hộ       | State        |
| `features/admin`         | PWA                      | Đăng nhập, ba màn quản trị | 6, 7         | API admin         | State        |

### billing

#### QuotaService

| Field        | Detail                                    |
| ------------ | ----------------------------------------- |
| Intent       | Nguồn sự thật duy nhất về số lượt còn lại |
| Requirements | 1.2–1.6, 2.1–2.7, 9.1–9.3                 |

##### Service Interface

```typescript
type UsageKind = "QUESTION" | "SCAN";

interface QuotaState {
  kind: UsageKind;
  used: number;
  limit: number | null;
  /** YYYY-MM-DD theo giờ Việt Nam; là ngày bắt đầu kỳ sau hoặc thuê bao nối sau; null khi không có. */
  resetsOn: string | null;
}

/** Tạo ở đầu lượt, dùng chung cho mọi nhánh chạy song song của lượt đó. */
interface TurnCharge {
  ref: string;
  charged: boolean;
  answered: boolean;
}

interface QuotaService {
  /** Không truyền tx thì tự mở transaction. */
  consume(
    input: { householdId: string; kind: UsageKind; ref: string },
    tx?: Prisma.TransactionClient,
  ): Promise<
    { allowed: true; charged: boolean } | { allowed: false; state: QuotaState }
  >;
  refund(
    kind: UsageKind,
    ref: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void>;
  /** Gọi một lần ở cuối lượt hỏi, trong finally. */
  settle(charge: TurnCharge): Promise<void>;
  snapshot(householdId: string): Promise<{
    plan: PlanSummary;
    subscription: { id: string; startsOn: string; expiresOn: string } | null;
    /** Ngày cuối của chuỗi thuê bao nối nhau; null khi là gói FREE. */
    paidThrough: string | null;
    usage: Record<UsageKind, QuotaState>;
  }>;
}
```

- Preconditions: `householdId` lấy từ token hoặc từ bản ghi đã kiểm quyền.
- Postconditions: `allowed: true` nghĩa là có đúng một `UsageCharge` cho `(kind, ref)`, trừ khi `QUOTA_ENFORCED=false`.
- `charged` là `true` chỉ khi chính lần gọi này ghi dòng mới. `AdvisoryService` gán nó vào `TurnCharge.charged`, và đặt `answered` khi nội dung của model tới được người dùng. Không nhánh nào tự hoàn lượt: `sendMessage` và `ask()` gọi `settle` một lần ở cuối.
- Invariants: gọi lại `consume` cùng `ref` không trừ thêm; `refund` gọi nhiều lần vẫn an toàn.

Thứ tự trong `consume`: thoát sớm nếu công tắc tắt → khoá `Household` → tìm lượt cùng `ref` → tìm thuê bao còn hạn hoặc `FREE` → đếm → ghi hoặc từ chối.

#### API nông hộ (`/api/v1/billing`, dùng `JwtAuthGuard` sẵn có)

| Method | Endpoint            | Request              | Response                                                                                                                                                                             | Errors                                             |
| ------ | ------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| GET    | `/billing/me`       | —                    | `snapshot` + `enforced` + `pending: { planId, planName, months, createdAt } \| null` + `lastDecision: { status, note, decidedAt } \| null` (chỉ khi lần gần nhất là từ chối hoặc gỡ) | 401                                                |
| GET    | `/billing/plans`    | —                    | `{ plans, payment: { bankName, accountNumber, accountHolder, transferContent } \| null }`; mỗi gói có `preview: { startsOn, carriedMonths, dropsCurrentPlan }`                       | 401                                                |
| POST   | `/billing/requests` | `{ planId, months }` | yêu cầu `PENDING`                                                                                                                                                                    | 400, 404 `PLAN_NOT_FOUND`, 409 `PLAN_NOT_FOR_SALE` |

#### API admin (`/api/v1/admin`, mọi route có `@AdminOnly()`, `EDITOR` nhận 403)

| Method | Endpoint                              | Request                                                                                     | Response                                           | Errors                                                                                   |
| ------ | ------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| GET    | `/admin/plans`                        | —                                                                                           | gói + số hộ đang dùng                              | 401                                                                                      |
| POST   | `/admin/plans`                        | `code, name, description?, monthlyPriceVnd, questionLimit, scanLimit, status`               | gói                                                | 400, 409 `PLAN_CODE_TAKEN`                                                               |
| PATCH  | `/admin/plans/:id`                    | như trên, trừ `code`                                                                        | gói                                                | 400, 404, 409 `FREE_PLAN_LOCKED`                                                         |
| GET    | `/admin/subscriptions`                | `view=pending\|active\|attention`, `planId?`, `search`, `page`, `limit` (tối đa 50)         | trang + số đếm từng view                           | 400                                                                                      |
| POST   | `/admin/subscriptions/:id/approve`    | `{ planId, months, priceVnd, amountVnd, note? }`; ba trường đầu là nội dung admin đang thấy | thuê bao                                           | 404, 409 `SUBSCRIPTION_NOT_PENDING`, 409 `SUBSCRIPTION_CHANGED`, 409 `PLAN_NOT_FOR_SALE` |
| POST   | `/admin/subscriptions/:id/reject`     | `{ note }`                                                                                  | thuê bao                                           | 400, 404, 409                                                                            |
| POST   | `/admin/subscriptions/:id/cancel`     | `{ note }`                                                                                  | thuê bao                                           | 400, 404, 409 `SUBSCRIPTION_NOT_ACTIVE`                                                  |
| GET    | `/admin/households`                   | `search`, `page`, `limit`                                                                   | hộ + gói + hạn dùng + lượt đã dùng                 | 400                                                                                      |
| GET    | `/admin/households/:id`               | —                                                                                           | `snapshot` + lịch sử thuê bao + `preview` theo gói | 404                                                                                      |
| POST   | `/admin/households/:id/subscriptions` | `{ planId, months, amountVnd, note? }`                                                      | thuê bao                                           | 400, 404, 409 `HOUSEHOLD_HAS_PENDING`                                                    |

### admin-access

| Method | Endpoint              | Request                 | Response                           | Errors                         |
| ------ | --------------------- | ----------------------- | ---------------------------------- | ------------------------------ |
| POST   | `/admin/auth/login`   | `{ email, password }`   | access token, `csrfToken`, `admin` | 401 `INVALID_CREDENTIALS`, 429 |
| POST   | `/admin/auth/refresh` | cookie + `X-CSRF-Token` | access token, `csrfToken`          | 401, 403                       |
| GET    | `/admin/auth/csrf`    | cookie                  | `{ csrfToken }`                    | —                              |
| POST   | `/admin/auth/logout`  | cookie + `X-CSRF-Token` | 204                                | 403                            |
| GET    | `/admin/auth/me`      | Bearer                  | `admin`                            | 401                            |

**Implementation Notes**

- Chuyển `auth-cookies.ts` sang `shared/auth/`, cho các hàm nhận bộ tên cookie; giá trị mặc định giữ nguyên hành vi của nông hộ.
- Đăng nhập sai email vẫn chạy `bcrypt.compare` với một hash giả để thời gian trả lời không lộ email có tồn tại hay không.
- Giới hạn 10 lần/phút dùng `@Throttle` với `getTracker` lấy `cf-connecting-ip`, thiếu thì lấy `req.ip`; IPv6 rút về dải /64. Thêm một giới hạn 60 lần/phút chung cho mọi địa chỉ, kiểm trước khi chạy bcrypt. API production chỉ nghe ở loopback sau Cloudflare Tunnel nên người ngoài không tự đặt được header này.
- `pnpm admin:create --email <email> --role ADMIN|EDITOR` hỏi mật khẩu qua terminal, không hiện chữ và không nhận mật khẩu từ biến môi trường hay tham số. Lệnh tạo mới, hoặc đặt lại mật khẩu, mở khoá và thu hồi mọi phiên cũ.

#### API nội dung chuyển sang `AdminUser`

| Nhóm      | Route                                                                                                                             | Số lượng |
| --------- | --------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Kiến thức | 19 route đang có `@Roles` ở `knowledge.controller.ts`, thêm `GET /knowledge/items`, `/knowledge/items/:id`, `/knowledge/profiles` | 22       |
| Tin tức   | `/news/admin/*`                                                                                                                   | 7        |
| Thời tiết | `POST /weather/ingest`                                                                                                            | 1        |

- Đường dẫn giữ nguyên. Ba route `GET` thêm vào hiện cho mọi nông hộ đọc cả bản nháp; PWA không gọi tới chúng.
- `GET /knowledge/reference/*`, `/knowledge/products`, `/weather/current`, `/news` vẫn dành cho nông hộ.
- `authorId`, `approvedBy`, `createdBy`, `KnowledgeAuditLog.actorId` không có khoá ngoại, nên giữ nguyên `id` khi chép là lịch sử vẫn đúng người.

### PWA

- `/profile/plan` → `features/billing/PlanScreen`, vào từ `AccountLinks.svelte` và từ nút "Xem gói". Dùng Design System v2 của PWA.
- `/admin/login`, `/admin` (Thuê bao), `/admin/plans`, `/admin/households` → `features/admin`.
- `routes/+layout.ts` thoát sớm khi đường dẫn là `/admin` hoặc bắt đầu bằng `/admin/`; `routes/admin/+layout.ts` tự kiểm phiên admin.
- `routes/+layout.svelte` không nạp `PwaOfflineShell` và không áp cỡ chữ của hộ trong `/admin`.
- Kit admin ở `lib/components/admin/`: nút, ô nhập, chọn, bảng, nhãn trạng thái, khung, hộp thoại. Kiểu ở `lib/styles/admin.css`, chỉ `routes/admin/+layout.svelte` nạp, mọi biến và quy tắc nằm dưới `.admin-portal`.
- Font Be Vietnam Pro bị loại khỏi precache bằng `globIgnores` trong `vite.config.ts`. Không khai báo `manifestTransforms`: thư viện sẽ bỏ transform mặc định, làm mất `200.html` và hỏng service worker của nông hộ. Chunk admin vẫn được tải trước như mọi route khác.
- Client API admin có kho access token riêng trong bộ nhớ. Khoá query bắt đầu bằng `['admin']`, không ghi vào cache offline và bị xoá khi admin đăng xuất.

#### Bản đồ hình thức từ `nomo-green`

| Phần            | Giá trị lấy từ `DESIGN.md`                                                              |
| --------------- | --------------------------------------------------------------------------------------- |
| Thanh trên      | 56px, `#104F9D`, logo trên nền trắng bo 8px, nhãn cổng "Quản trị"                       |
| Menu trái       | 232px, nền trắng, mục cao 36px, mục chọn nền `#E8F0FA` chữ `#104F9D` 600                |
| Nút chính       | `#2E7D32`, hover `#276A2A`, nhấn `#1F5A23`, cao 36px, bo 4px                            |
| Ô nhập          | cao 36px, viền `#C8CDD3`, bo 4px, nhãn ở trên; dưới 1024px cao 44px, chữ 16px           |
| Focus           | viền 2px `#104F9D`; trên nền xanh dương (thanh trên) viền trắng                         |
| Form gói        | trang riêng `/admin/plans/new` và `/admin/plans/[id]`; hộp thoại chỉ để xác nhận        |
| Khung           | trắng, viền `#E1E4E8`, bo 6px, không bóng                                               |
| Bảng            | đầu bảng 40px nền `#F8F9FA`, dòng 48px, tiền canh phải; dưới 1024px thành danh sách thẻ |
| Nhãn trạng thái | 22px, bo 4px, không chấm: chờ duyệt vàng, đang dùng xanh lá, từ chối đỏ, nháp xám       |
| Chữ             | Be Vietnam Pro 400/500/600, tự lưu trong `static/fonts/be-vietnam-pro`                  |
| Tiền, ngày      | `29.000 ₫`, `30/10/2026`                                                                |

## Data Models

```mermaid
erDiagram
  Household ||--o{ Subscription : has
  Household ||--o{ UsageCharge : spends
  Plan ||--o{ Subscription : sold_as
  Subscription ||--o{ UsageCharge : covers
  AdminUser ||--o{ AdminSession : opens
  AdminUser ||--o{ Subscription : decides
  AdminUser ||--o{ Subscription : cancels
```

| Bảng           | Cột chính                                                                                                                                                                                                                                                                                                                | Ràng buộc                                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Plan`         | `code` varchar(30), `name` varchar(80), `description?`, `monthlyPriceVnd` int, `questionLimit?` int, `scanLimit?` int, `status` (`DRAFT`, `ACTIVE`, `RETIRED`)                                                                                                                                                           | `code` duy nhất; CHECK giá và hạn mức ≥ 0; danh sách sắp theo giá                                                                                                                |
| `Subscription` | `householdId`, `planId`, `months` int, `carriedMonths` int mặc định 0, `priceVnd` int (giá lúc yêu cầu), `amountVnd?` int (tiền nhận), `status` (`PENDING`, `ACTIVE`, `REJECTED`, `CANCELED`), `startsOn?` date, `expiresOn?` date, `note?`, `decidedById?`, `decidedAt?`, `cancelNote?`, `canceledById?`, `canceledAt?` | Chỉ mục duy nhất một phần: một `PENDING` mỗi hộ; CHECK `months` 1–12, `carriedMonths` ≥ 0; CHECK `ACTIVE` phải có hai ngày; index `(status, expiresOn)`, `(householdId, status)` |
| `UsageCharge`  | `householdId`, `subscriptionId?`, `kind`, `ref` varchar(160), `createdAt`                                                                                                                                                                                                                                                | Duy nhất `(kind, ref)`; index `(householdId, kind, subscriptionId, createdAt)`                                                                                                   |
| `AdminUser`    | `email` duy nhất, `passwordHash`, `displayName`, `role` (`ADMIN`, `EDITOR`), `isActive`                                                                                                                                                                                                                                  | —                                                                                                                                                                                |
| `AdminSession` | `adminUserId`, `tokenHash` duy nhất, `previousTokenHash?` duy nhất, `rotatedAt?`, `createdAt`, `expiresAt`, `revokedAt?`, `lastUsedAt`                                                                                                                                                                                   | Xoá theo `AdminUser`                                                                                                                                                             |

Ba gói ban đầu được chèn trong migration bằng `ON CONFLICT (code) DO NOTHING`, nên production có gói mà không cần chạy seed.

Cùng migration đó chép `Account` có vai trò `EDITOR`, `ADMIN` và `loginIdentifier` là email sang `AdminUser`, giữ nguyên `id` và vai trò, đặt `isActive = false`. Bản ghi `Account` cũ giữ nguyên: nó vẫn đăng nhập được như một nông hộ nhưng không còn quyền biên tập.

## Error Handling

| Tình huống                            | Phản hồi                                       | Câu hiện cho người dùng                                                                                                         |
| ------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Hết lượt hỏi, gói Miễn phí            | `answer.quota`                                 | "Bạn đã dùng hết lượt hỏi miễn phí. Chọn gói để hỏi tiếp nhé." + "Xem gói"                                                      |
| Hết lượt hỏi, gói trả phí             | `answer.quota`                                 | "Bạn đã dùng hết {limit} câu hỏi của kỳ này. Lượt mới có từ ngày {resetsOn}." (bỏ câu sau khi `resetsOn` là `null`) + "Xem gói" |
| Hết lượt quét                         | 402 `QUOTA_EXCEEDED`                           | Câu tương tự cho quét ảnh, ở thẻ chẩn đoán                                                                                      |
| Chạm trần AI trong trò chuyện         | Câu cố định, HTTP 200                          | "Hôm nay bạn đã dùng trợ lý rất nhiều. Vui lòng thử lại sau."                                                                   |
| Chạm trần AI khi quét                 | Ca `FAILED`, mã `AI_DAILY_LIMIT`, đã hoàn lượt | Câu trên, không có nút thử lại                                                                                                  |
| Chạm trần AI ở `/speech`, `/capture`  | 429 `AI_DAILY_LIMIT`                           | "Hôm nay bạn đã dùng trợ lý rất nhiều. Vui lòng thử lại sau."                                                                   |
| Yêu cầu bị sửa sau khi admin mở trang | 409 `SUBSCRIPTION_CHANGED`                     | "Yêu cầu vừa được thay đổi. Vui lòng kiểm tra lại." + tải lại danh sách                                                         |
| Hai admin cùng duyệt                  | 409 `SUBSCRIPTION_NOT_PENDING`                 | "Yêu cầu này đã được xử lý." + tải lại danh sách                                                                                |
| Lỗi DB khi trừ lượt                   | Lỗi 500 như hiện nay, không gọi model          | "Máy chủ đang gặp sự cố..."                                                                                                     |

## Testing Strategy

- **Unit**: cộng tháng (31/01, năm nhuận), mốc kỳ, quy tắc bắt đầu thuê bao, nội dung chuyển khoản.
- **Integration (PostgreSQL thật)**: 20 lệnh `consume` song song với 1 lượt còn lại; hoàn lượt; gửi lại ca quét; hai lệnh duyệt đồng thời; một `PENDING` mỗi hộ; hai lần gửi song song cùng `clientMessageId`; yêu cầu bị sửa giữa lúc xem và lúc duyệt.
- **Controller**: ma trận token (nông hộ, `Account.role=ADMIN`, admin, hết hạn) trên mọi route `/admin/*` và 30 route nội dung.
- **E2E**: hết lượt → xem gói → báo chuyển khoản → admin duyệt → hỏi tiếp được.
- **Visual**: `/admin` ở 1280×800 và 390×844.

## Security Considerations

| Mối đe doạ                                  | Biện pháp                                                                                                               |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Nông hộ gọi API admin                       | `AdminAuthGuard` kiểm `typ` và `AdminSession`; test ma trận token                                                       |
| Thêm route admin quên guard                 | Test quét mọi route `/admin/*` và danh sách route nội dung, thiếu `AdminAuthGuard` thì hỏng                             |
| Dò mật khẩu admin                           | 10 lần/phút/địa chỉ (IPv6 theo /64), 60 lần/phút toàn hệ thống, mật khẩu tối thiểu 12 ký tự, thời gian trả lời đều nhau |
| Tự đổi hộ trong yêu cầu mua                 | Không nhận `householdId`; `forbidNonWhitelisted` đã bật                                                                 |
| Mật khẩu seed mặc định trên production      | Seed dừng khi thiếu biến hoặc dùng mật khẩu mẫu; tài khoản biên tập chép sang bị khoá tới khi đặt mật khẩu mới          |
| Đổi yêu cầu ngay trước khi duyệt            | Lệnh duyệt gửi kèm gói, số tháng, giá admin đã thấy; server so trong transaction                                        |
| Lấy được refresh token admin                | Cookie không gắn `Domain`; dùng lại token cũ thì thu hồi phiên; tối đa 7 ngày                                           |
| Đọc câu trả lời hiện dần rồi được hoàn lượt | Đã gửi phần nào thì tính là đã trả lời                                                                                  |
| Gửi âm thanh dài để đốt chi phí             | 2 MB mỗi tệp, 60 lời gọi nghe mỗi ngày                                                                                  |
| Báo chuyển khoản hai lần cho một lần trả    | Hộp duyệt hiện ngày và số tiền của lần duyệt gần nhất                                                                   |
| Lộ SĐT, email                               | Chỉ trả cho admin đã đăng nhập; bộ lọc lỗi bỏ query string trước khi ghi log                                            |

## Migration Strategy

```mermaid
flowchart LR
  M[Chạy migration thêm bảng] --> D[Deploy, QUOTA_ENFORCED=false]
  D --> C[Tạo admin, đặt lại mật khẩu biên tập viên, đặt tài khoản ngân hàng]
  C --> K[Kiểm tra admin và màn gói]
  K --> E[QUOTA_ENFORCED=true]
  E -->|có sự cố| O[Đặt false rồi make prod-api-recreate]
```

- `make prod-restart` không nạp lại `.env.prod`. Target mới `prod-api-recreate` chạy `up -d --no-build --force-recreate --wait api`; kiểm bằng `GET /billing/me` trả đúng `enforced`.
- Khi công tắc tắt thì không ghi lượt, nên lần bật đầu mọi hộ bắt đầu từ 0. Bật lại sau một lần tắt thì lượt đã ghi trước đó vẫn được tính.
- Từ lúc deploy, API biên tập chỉ nhận token `AdminUser`. Biên tập viên phải được đặt lại mật khẩu ngay sau deploy, không phụ thuộc `QUOTA_ENFORCED`.
- Lùi lại không cần đổi schema: năm bảng mới có thể để nguyên, và `Account.role` cũ còn nguyên nên bản trước vẫn cho biên tập viên đăng nhập.

## Supporting References

- Chi phí, giá model và phương án đã loại: `research.md`.
