# NomoGreen AI — Phân tích nghiệp vụ & Toán (bản tổng hợp)

> Phiên bản: 0.4 (bản nghiệp vụ & toán; tách phần kỹ thuật) · Ngày: 2026-12-16
> Tài liệu này thay thế cho 3 bản rời trước đây:
>
> 1. `phan-tich-nghiep-vu.md` — khung B2C & trồng trọt
> 2. `phan-tich-nghiep-vu-nong-ho-viet-nam.md` — định hướng nông hộ Việt Nam
> 3. `phan-tich-nghiep-vu-chan-nuoi-thuy-san.md` — chăn nuôi, thủy sản, VAC
>
> Nguồn đối chiếu giao diện: `docs/mock/NomoGreen – Design System & Trang chủ.html` (Design System v2, 97 màn/board, gọi tắt là **mock DS v2**).
>
> **Phạm vi tài liệu (v0.4):** nguồn chuẩn về **nghiệp vụ, quy tắc, toán nghiệp vụ, phạm vi sản phẩm và đối chiếu thiết kế**. Các nội dung **kỹ thuật** — mô hình dữ liệu kỹ thuật, thuật toán/ngưỡng hội thoại, kiến trúc, API, state machine, NLP/LLM, lưu trữ/offline, stack, lộ trình & kiểm thử kỹ thuật — đã tách sang **`docs/ke-hoach-ky-thuat.md`**.
>
> **Bổ sung v0.3/v0.4:** hội thoại thu thập dữ liệu ít nhập liệu (0-text-first) — nguyên tắc P11–P12 (3.1), luồng 7.11, quy tắc `BR-CV-*` (8.4); chi tiết kỹ thuật: mô hình dữ liệu (§1), thuật toán/tham số (§2), kiến trúc–API–triển khai (§3) tại `docs/ke-hoach-ky-thuat.md`.
>
> **Thứ tự ưu tiên khi xung đột:**
>
> 1. Định hướng nông hộ Việt Nam (Đ1–Đ3) quyết định phạm vi, đối tượng, độ đơn giản và phân kỳ.
> 2. Mô hình tổng quát VAC / chăn nuôi / thủy sản quyết định mô hình dữ liệu và quy tắc liên lĩnh vực.
> 3. Mock DS v2 quyết định token giao diện, tên gọi hiển thị, cấu trúc màn hình và luồng thao tác; ngoại lệ được đánh dấu rõ ở mục 12.4.
> 4. Phần **Toán** (mục 10) chuẩn hóa công thức và quy ước tính từ các quy tắc nghiệp vụ. Tham số nào chưa có chuyên gia chốt thì ghi `[cần chốt]`, lưu trong cấu hình có phiên bản, không hard-code.
>
> **Quy ước trạng thái trong tài liệu:** `[Chuẩn hóa mới]` = quy tắc/công thức được bổ sung khi hợp nhất; `[Mock lệch chuẩn]` = điểm mock cần sửa hoặc đã có quyết định xử lý ở mục 12.4; `[Cần chốt]` = câu hỏi mở về nghiệp vụ/pháp lý/dữ liệu; `[Kế hoạch kỹ thuật]` = đề xuất triển khai kỹ thuật (chỉ dùng ở `docs/ke-hoach-ky-thuat.md`).

---

## 1. Tổng quan sản phẩm

### 1.1 Định vị & chuỗi giá trị

**NomoGreen** đồng hành từ **gieo trồng / thả nuôi → chăm sóc hằng ngày → trước khi dùng vật tư → thu hoạch / xuất bán → bữa ăn gia đình**.

Ba câu hỏi lõi của nông hộ mà mọi tính năng phải phục vụ:

1. **"Cây/con bị gì, làm sao?"** — hỏi bằng lời nói hoặc chụp ảnh; chẩn đoán chỉ trong danh mục có dữ liệu, ưu tiên biện pháp canh tác → sinh học → hóa học theo IPM.
2. **"Thuốc/phân này dùng được không, pha bao nhiêu?"** — chụp nhãn, đọc thành phần/liều/cách ly/ngưng thuốc theo đơn vị dân gian (bình 16 lít, sào, gốc, lít nước uống).
3. **"Bao giờ ăn được, bán được?"** — đếm ngược cửa sổ an toàn, kiểm tra trước thu hoạch/xuất bán, cờ "không nên dùng" cho trứng/sữa trong thời gian ngưng thuốc.
4. **"Hôm nay cần làm gì?"** — nhắc việc theo quy trình cây/con × vùng, cảnh báo thời tiết/dịch bệnh, gộp thành 2–3 việc/ngày.

Chuỗi an toàn mở rộng cho VAC:

```
Vật tư (thuốc BVTV · phân bón · thuốc thú y · vắc-xin · thức ăn · hóa chất xử lý nước)
  → Đọc nhãn & kiểm tra trước khi dùng
  → Nhật ký sản xuất (tự sinh hoặc ghi 1 chạm / giọng nói)
  → Cửa sổ an toàn: thời gian cách ly (cây) / ngưng thuốc (thịt, trứng, sữa, cá)
  → Kiểm tra trước thu hoạch / xuất bán / giết mổ / dùng trứng
  → Hồ sơ nguồn gốc QR (R3)
  → Bữa ăn an toàn & thực đơn từ nhà (hoãn ở R1, thiết kế sẵn theo mock)
```

**Bề mặt nhập liệu chính là hội thoại có cấu trúc:** thay vì bắt nông hộ điền biểu mẫu, người dùng nói/chụp/chạm; AI hiểu ý định, nhận diện thông tin, chỉ hỏi những gì còn thiếu/mơ hồ (mỗi lượt một câu, ưu tiên chip và giọng nói), tóm tắt thành thẻ xác nhận rồi mới lưu vào Trang trại/nhật ký. Luồng này áp dụng cho mọi thao tác tạo–sửa dữ liệu (trang trại, khu vực, cây/con/ao, nhật ký, nhắc việc, thu hoạch) — chi tiết nghiệp vụ tại 7.11, quy tắc `BR-CV-*` tại 8.4, phần kỹ thuật tại `docs/ke-hoach-ky-thuat.md`.

### 1.2 Khác biệt so với các app hiện có

Các app nông nghiệp thường cho từng công cụ rời rạc (nhận diện sâu bệnh, thời tiết, hỏi đáp, nhật ký, giá, chi phí, cộng đồng). NomoGreen giữ các tiện ích đó nhưng nối bằng **ngữ cảnh trang trại** và **chuỗi an toàn**, để mắt xích trước tự sinh dữ liệu cho mắt xích sau:

| #   | Tính năng phổ biến         | Cách NomoGreen tích hợp                                                             | Giá trị gia tăng                                                                                   |
| --- | -------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | AI nhận diện cây, sâu bệnh | Chẩn đoán ảnh + bộ câu hỏi triệu chứng (vật nuôi/cá) gắn vào đơn vị sản xuất cụ thể | Chẩn đoán → biện pháp → kiểm tra vật tư/liều → nhắc theo dõi → ghi nhật ký                         |
| 2   | Thời tiết                  | Thời tiết xã + cảnh báo theo loài/cây là đầu vào của kiểm tra hành động và lịch     | Sắp mưa/nắng gắt/oi bức → đổi khung giờ phun, giảm cho ăn, bật sục khí                             |
| 3   | Hỏi đáp mùa vụ             | Trợ lý AI + thời vụ theo vùng + quy trình mẫu                                       | Trả lời theo vị trí, cây/con đang có, giai đoạn, dữ liệu đã duyệt và nêu nguồn                     |
| 4   | Hồ sơ, nhật ký             | Trang trại → khu vực → đơn vị sản xuất → nhật ký sự kiện                            | Nhật ký tự sinh từ kiểm tra/nhắc việc; ghi bằng giọng nói; offline                                 |
| 5   | Giá nông sản, vật tư       | Giá theo vùng, liên kết chi phí/năng suất (R2)                                      | Mức tham khảo, cảnh báo ngưỡng giá; không phải sàn giao dịch                                       |
| 6   | Chi phí, năng suất         | Sổ thu chi đơn giản thay cho báo cáo tài chính (R2)                                 | Ghi tiền bằng giọng nói; lãi lỗ theo vụ/lứa; bỏ FCR/tỷ lệ đẻ khỏi màn đại chúng nhưng vẫn tính nền |
| 7   | Cộng đồng                  | Lối thoát khi AI chưa chắc (R3)                                                     | Chia sẻ ca chẩn đoán, kiểm duyệt chặn quảng bá thuốc cấm                                           |

**Điểm mới khó sao chép:** đọc nhãn vật tư theo đơn vị dân gian; kiểm tra trước hành động; cửa sổ an toàn đa sản phẩm; kiểm tra trước thu hoạch; hồ sơ nguồn gốc; quy tắc liên lĩnh vực VAC; tư vấn theo vùng dựa trên kho tri thức được duyệt.

---

## 2. Người dùng & bối cảnh nông hộ Việt Nam

### 2.1 Persona chuẩn

| Persona                         | Mô tả                                                                              | Nhu cầu chính                                                                                                                    | Ưu tiên                                   | Quan hệ bản cũ                       |
| ------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------ |
| **N1 — Hộ chỉ trồng rau**       | Vài sào rau màu, vừa ăn vừa bán ở chợ xã/thương lái; tuổi 40–65, gõ chậm, mắt kém. | Hỏi bệnh bằng giọng nói/ảnh; biết thuốc/phân dùng được không, pha bao nhiêu; nhắc việc; biết ngày ăn được.                       | **Chính**                                 | P2 + P3 rút gọn                      |
| **N2 — Hộ chỉ nuôi**            | Vài chục đến vài trăm gà/vịt, hoặc một ao cá/bể bạt nhỏ.                           | Lịch tiêm phòng; nhận biết sớm dịch; liều thuốc theo số con/lít nước; ngày ngưng thuốc trước khi bán/ăn trứng; cảnh báo nước ao. | **Chính**                                 | P4 + P5                              |
| **N3 — Hộ VAC**                 | Vườn + chuồng + ao nhỏ.                                                            | Một màn "Hôm nay" gộp việc cả 3 lĩnh vực; biết hoạt động bên này ảnh hưởng bên kia (thuốc phun vườn, phân chuồng, nước ao).      | **Chính**                                 | P6; tự bật khi khai báo ≥ 2 lĩnh vực |
| **N4 — Người trồng rau đô thị** | Ban công, sân thượng, chậu/thùng xốp; ít kinh nghiệm; dùng điện thoại thành thạo.  | Dùng ngay, hỏi nhanh bằng ảnh, thông tin an toàn cho con.                                                                        | Phụ — vẫn dùng được, không thiết kế riêng | P1                                   |

Persona demo xuyên suốt của mock DS v2: **Cô Lan, Uy Nỗ, Đông Anh, Hà Nội** — hộ VAC gồm vườn rau 120 m² (6 loại cây), đàn gà 42 con (30 thịt + 12 mái đẻ), 4 lợn thịt và ao cá 300 m².

### 2.2 Đặc điểm chung cần thiết kế theo

| Đặc điểm nông hộ                                                  | Hệ quả thiết kế / nghiệp vụ                                                                                                                                                                                              |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tuổi 40–65, gõ chữ chậm, mắt kém                                  | **Giọng nói là cách nhập chính**; chữ to, nút lớn (CTA 52 px, nút cặp 44 px); câu trả lời có nút **nghe đọc**; chế độ Chữ lớn ×1,15 toàn bộ thang chữ; tối thiểu 12 px                                                   |
| Android cấu hình thấp, mạng yếu ở ruộng/chuồng                    | App nhẹ; ghi nhật ký, xem lịch, xem cách ly hoạt động **offline**, đồng bộ khi có mạng; ảnh chẩn đoán vào hàng đợi; nén ảnh trước khi tải                                                                                |
| Quen Zalo, Facebook, YouTube                                      | Đăng nhập SĐT + OTP (mock có thêm Zalo/Google/Apple — `[Cần chốt]`); cân nhắc nhắc việc qua Zalo/SMS; chia sẻ báo cáo/hồ sơ qua Zalo                                                                                     |
| Tin cán bộ khuyến nông, thú y xã, đại lý, hàng xóm                | Mọi câu trả lời có **Nguồn** (tên nguồn, vùng, ngày cập nhật); có **danh bạ khuyến nông/thú y xã** làm lối thoát; khi nghi dịch hướng dẫn gọi thú y địa phương                                                           |
| Đo diện tích bằng sào/công; pha thuốc theo bình 16 lít, nắp, thìa | Hiển thị liều theo đơn vị dân gian vùng; quy đổi cấu hình; luôn quy về bình 16 lít hoặc lít nước uống cho N con; hiển thị công thức để kiểm tra                                                                          |
| Gõ chữ chậm, ngại điền biểu mẫu dài                               | **Nguyên tắc 0 trường gõ tay bắt buộc:** giọng nói là đường nhập chính; câu hỏi một ý mỗi lượt, trả lời bằng chip/chạm/ảnh/số bước; luôn có "Không biết / Để sau"; xác nhận 1 lần bằng thẻ tóm tắt; form chỉ là fallback |
| Nói tự nhiên, dùng từ địa phương và đơn vị dân gian               | AI hiểu câu nói đời thường ("hôm nay trồng 1 luống rau cải", "nửa sào", "hai chục con"), chuẩn hóa về dữ liệu có cấu trúc, hỏi lại bằng lựa chọn khi mơ hồ; không bắt nhập mã danh mục hay đơn vị kỹ thuật               |
| Làm theo lịch âm                                                  | Lịch hiển thị cả âm lịch và dương lịch; tính toán lịch dùng dương lịch, chỉ quy đổi âm lịch khi hiển thị                                                                                                                 |
| Gọi tên cây/con/sâu bệnh theo tiếng địa phương                    | Từ điển tên chuẩn + tên địa phương; AI chuẩn hóa về tên chuẩn khi tra dữ liệu, khi trả lời dùng tên quen vùng                                                                                                            |
| Mua thuốc theo lời đại lý                                         | Chụp nhãn → kiểm tra "dùng được không" là điểm chạm chính; cảnh báo hoạt chất cấm/ngoài danh mục                                                                                                                         |
| Con cháu cài đặt giúp; nhiều người cùng chăm                      | Chế độ hộ gia đình, thêm thành viên cùng ghi nhật ký (nhắc cả nhà — mock có "Chú Hùng"); phân biệt người tạo sự kiện                                                                                                     |
| Sợ mất mùa, sợ tồn dư ảnh hưởng con nhỏ/người già                 | Tín hiệu an toàn dễ hiểu (đèn giao thông A/B/C, đếm ngược ngày); cảnh báo nghiêm hơn khi nhà có trẻ nhỏ/người cao tuổi/bà bầu                                                                                            |

### 2.3 Pain point chung

- Không biết thuốc/phân đang có trong nhà dùng được cho cây/con nào, liều bao nhiêu, bao lâu sau mới ăn/bán được.
- Nhãn vật tư chữ nhỏ, nhiều thuật ngữ; mua theo lời đại lý.
- Quên lịch tưới/bón/phun/tiêm phòng; quên đã dùng gì, ngày nào.
- Không phân biệt được sâu bệnh/vật nuôi bị gì để xử lý đúng; phát hiện dịch muộn.
- Dùng kháng sinh tùy tiện để "phòng bệnh" → tồn dư, kháng kháng sinh; ăn trứng/thịt ngay khi gà đang uống thuốc.
- Cá chết do thiếu oxy/nước xấu nhưng tưởng do bệnh → dùng thuốc sai.
- Tính sai liều: thuốc theo trọng lượng × số con; hóa chất theo thể tích nước ao.

---

## 3. Nguyên tắc thiết kế, bản đồ chức năng & thuật ngữ

### 3.1 Các nguyên tắc bất biến

| Mã                    | Nguyên tắc                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P1                    | **Không bắt khai báo trước khi nhận giá trị:** "Dùng ngay" cho phép hỏi AI, chụp ảnh, đọc nhãn, kiểm tra trước dùng; AI hỏi tối đa 2 câu ngắn để lấy ngữ cảnh, không chặn câu trả lời, rồi mời lưu vào trang trại.                                                                                                                                                       |
| P2                    | **Rule Engine quyết định, AI diễn giải:** mọi kết luận ảnh hưởng sức khỏe (kiểm tra trước hành động, kiểm tra trước thu hoạch/bán, cảnh báo dịch) do bộ quy tắc xác định, giải thích được, kiểm toán được; LLM không được nâng mức kết luận.                                                                                                                             |
| P3                    | **AI dựa trên dữ liệu hệ thống (Đ2):** chỉ dùng mục tri thức **Đã duyệt** và **còn hiệu lực**; thuốc, liều, thời gian cách ly/ngưng thuốc, lịch tiêm phòng, kết luận an toàn chỉ lấy từ dữ liệu có cấu trúc, không tự sinh.                                                                                                                                              |
| P4                    | **Tư vấn theo vùng (Đ3):** ưu tiên dữ liệu `xã → tỉnh → vùng → toàn quốc`; tính năng bật theo mức phủ dữ liệu vùng; chưa có dữ liệu thì ẩn hoặc ghi rõ đang dùng dữ liệu cấp trên.                                                                                                                                                                                       |
| P5                    | **Đơn giản hóa cho nông hộ (Đ1):** chỉ hiện đúng phần hộ đang có; bỏ/hoãn đo đạc kỹ thuật cao; quy trình mẫu, câu hỏi quan sát thay cho thiết bị; tối đa 2–3 việc/ngày.                                                                                                                                                                                                  |
| P6                    | **An toàn thận trọng khi thiếu dữ liệu:** không xác định được thời gian cách ly/ngưng thuốc → không bao giờ kết luận "An toàn"; vật tư không đọc được nhãn/không có CSDL → kết luận tối đa B; hiển thị độ tin cậy và mức đầy đủ dữ liệu.                                                                                                                                 |
| P7                    | **Truy vết & phiên bản:** lưu input snapshot + kết luận + mã lý do + phiên bản rule pack, phiên bản tri thức, phiên bản mô hình cho mỗi lần kiểm tra/trả lời.                                                                                                                                                                                                            |
| P8                    | **Miễn trừ trách nhiệm rõ ràng:** kết quả là đánh giá sơ bộ dựa trên thông tin người dùng ghi, không thay thế xét nghiệm dư lượng/chẩn đoán thú y; nội dung dinh dưỡng không phải lời khuyên y tế.                                                                                                                                                                       |
| P9                    | **Quyền riêng tư mặc định:** chỉ lưu vị trí mức cần thiết (tỉnh/xã + tọa độ làm tròn nếu cho phép GPS); trang QR mặc định ẩn vị trí chính xác và thông tin cá nhân; cho phép xuất/xóa dữ liệu.                                                                                                                                                                           |
| P10                   | **Dữ liệu theo dòng sự kiện:** số con, tồn kho, cửa sổ an toàn được tính từ chuỗi sự kiện có ngày/giờ; sửa/xóa là tạo phiên bản, không xóa cứng, và phải tính lại các kết quả phụ thuộc.                                                                                                                                                                                 |
| P11 `[Chuẩn hóa mới]` | **Hội thoại trước, biểu mẫu sau (0-text-first):** mọi luồng tạo/sửa dữ liệu ưu tiên giọng nói + chip + ảnh + GPS; AI hiểu ý định, nhận diện thông tin còn thiếu, hỏi từng câu ngắn có lựa chọn, luôn cho "Không biết/Để sau", tóm tắt thành thẻ xác nhận và chỉ lưu khi người dùng đồng ý. Không có trường chữ nào bắt buộc phải gõ tay.                                 |
| P12 `[Chuẩn hóa mới]` | **Bản nháp tách khỏi dữ liệu chính thức; chỉ lưu sau xác nhận:** thông tin hiểu từ câu nói chỉ tạo bản nháp có ghi nguồn từng trường; AI không tự lưu vào dữ liệu chính thức. Chỉ sau khi người dùng xác nhận và bộ quy tắc nghiệp vụ kiểm tra mới lưu trọn gói; giá trị `không rõ/để sau` được ghi rõ, không tự bịa, không chặn nếu không phải trường an toàn bắt buộc. |

### 3.2 Bản đồ chức năng

```mermaid
flowchart LR
    subgraph M1[M1 · Trang chủ & khung]
      HOME[Trang chủ cá nhân hóa] --- NOTI[Thông báo]
      HOME --- UTIL[Tất cả tiện ích]
      HOME --- AIBS[Trợ lý AI bottom sheet]
    end
    subgraph M2[M2 · Onboarding & Trang trại]
      OB[Đăng nhập OTP] --> START{Chọn cách bắt đầu}
      START -->|Dùng ngay| HOME
      START -->|Khai báo| WZ[Wizard: Vị trí → Loại hình → Cây/con → Chi tiết → Mục tiêu]
      WZ --> FARM[Trang trại: vườn · chuồng · ao]
    end
    subgraph M3[M3 · Trợ lý AI & chẩn đoán]
      CHAT[Chat chữ / giọng nói / ảnh]
      CAP["Hội thoại tạo dữ liệu: hiểu ý định → hỏi thiếu → xác nhận"]
      DRAFT["Bản nháp: khu vực + đơn vị sản xuất + nhật ký"]
      DIAG[Chẩn đoán cây · vật nuôi · cá]
      IDENT[Nhận diện cây/con]
    end
    subgraph M4[M4 · Vật tư & kiểm tra trước hành động]
      LBL[Đọc nhãn vật tư] --- LOOK[Tra cứu]
      LOOK --- INV[Kho vật tư]
      CHECK[Kiểm tra trước khi tưới/bón/phun/dùng thuốc/cá]
    end
    subgraph M5[M5 · Sản xuất & lịch]
      OVER[Trang trại / tổng quan] --- DETAIL[Chi tiết cây · đàn · ao]
      LOG[Nhật ký sản xuất] --- CAL[Lịch & nhắc việc]
      TMPL[Quy trình mẫu] --- REPORT[Báo cáo sức khỏe & rủi ro]
    end
    subgraph M6[M6 · An toàn thực phẩm & truy xuất]
      SAFE[Trung tâm an toàn thực phẩm] --> PREHARVEST[Kiểm tra trước thu hoạch / bán]
      PREHARVEST --> HARVEST[Ghi nhận thu hoạch / xuất bán]
      HARVEST --> TRACE[Hồ sơ nguồn gốc / QR]
    end
    subgraph M7[M7 · Tiện ích & đời sống]
      WEATHER[Thời tiết & cảnh báo] --- SEASON[Thời vụ]
      PRICE[Giá nông sản] --- FIN[Chi phí & năng suất]
      FOOD[Thực đơn & dinh dưỡng] --- COMM[Cộng đồng]
      ME[Thành viên · cài đặt · gói]
    end
    subgraph M8[M8 · Chăn nuôi]
      HERD[Sổ đàn / hồ sơ đàn]
      VAX[Lịch tiêm phòng]
      VET[Chẩn đoán & cảnh báo dịch]
    end
    subgraph M9[M9 · Thủy sản]
      POND[Sổ ao / lứa thả]
      WATER[Quan sát môi trường nước]
      FEED[Cho ăn & thu hoạch cá]
    end
    subgraph M10[M10 · Back-office]
      KB[Kho tri thức & duyệt nội dung]
      REGION[Dữ liệu vùng · đơn vị · tên địa phương]
      FEEDBACK[Câu hỏi chưa có dữ liệu · phản hồi]
    end

    AIBS --> CHAT
    CHAT --> DIAG
    CHAT --> CHECK
    CHAT --> CAP
    CAP --> DRAFT
    DRAFT -->|Đúng, lưu| FARM
    DRAFT -->|Đúng, lưu| LOG
    DIAG --> CHECK
    LBL --> CHECK
    CHECK --> LOG
    CHECK --> SAFE
    CAL --> CHECK
    LOG --> SAFE
    LOG --> REPORT
    SAFE --> PREHARVEST
    HARVEST --> FOOD
    WEATHER --> CHECK
    WEATHER --> CAL
    HERD --> VAX
    HERD --> VET
    VET --> CHECK
    POND --> WATER
    POND --> FEED
    KB --> CHAT
    KB --> REGION
    REGION --> SEASON
    REGION --> WEATHER
    M7 --> HOME
```

**Liên kết cốt lõi:** mọi thực thể quan trọng (chẩn đoán, kiểm tra, sự kiện, thu hoạch) gắn với một **đơn vị sản xuất (`PRODUCTION_UNIT`)** thuộc **khu vực (`SITE`)** trong **trang trại (`FARM`)**. Nếu người dùng chưa khai báo, hệ thống tạo "cây/đàn tạm" từ ngữ cảnh hội thoại và mời lưu lại.

**Luồng tạo dữ liệu hợp nhất:** mọi yêu cầu ghi dữ liệu — dù từ chat, nút "Thêm cây/đàn/ao", nhật ký nhanh, nhắc việc, thu hoạch hay onboarding — đều theo cùng một cách: người dùng nói/chụp/chạm → hệ thống tạo bản nháp có ghi nguồn từng thông tin → hỏi bổ sung nếu thiếu → thẻ xác nhận → chỉ lưu chính thức sau khi người dùng đồng ý và quy tắc nghiệp vụ kiểm tra. AI trả lời câu hỏi tư vấn từ kho tri thức; dữ liệu do người dùng tạo có ghi nguồn (nói/chọn/ảnh/ngữ cảnh/mặc định). Chi tiết kỹ thuật tại `docs/ke-hoach-ky-thuat.md` §3.

### 3.3 Mô hình VAC & rủi ro liên lĩnh vực

```mermaid
flowchart LR
    V["Vườn<br/>rau, cây ăn trái, gia vị"]
    A["Ao / bể<br/>cá, ốc, ếch"]
    C["Chuồng<br/>gà, vịt, ngan, cút"]
    BA["Bữa ăn gia đình<br/>rau · trứng · thịt · cá"]

    C -- "phân chuồng ủ hoai" --> V
    V -- "rau, cỏ, phụ phẩm" --> C
    V -- "rau, bèo" --> A
    A -- "nước ao tưới" --> V
    C -- "phụ phẩm" --> A
    V -. "thuốc BVTV trôi, rửa bình phun" .-> A
    V -. "gà thả ăn rau vừa phun" .-> C
    C -. "thuốc/nước thải chuồng" .-> A
    V --> BA
    C --> BA
    A --> BA
```

Mũi tên nét đứt là **rủi ro liên lĩnh vực**, kiểm soát bằng gói quy tắc `BR-X-*` (mục 7.7, danh mục mục 8.3). VAC chỉ bật khi hộ khai báo ≥ 2 lĩnh vực, nhưng mô hình dữ liệu phải tổng quát hóa ngay từ R1 để không phải làm lại.

### 3.4 Thuật ngữ chuẩn (thống nhất với mock DS v2)

| Thuật ngữ                               | Định nghĩa / phạm vi sử dụng                                                                                                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Trang trại**                          | Tên chung cho vườn, chuồng, ao của một hộ; thay cho "Khu vườn" ở thanh điều hướng. Entity nội bộ `FARM`. Tên hiển thị mặc định "Trang trại của tôi"/"Vườn nhà cô Lan".                 |
| **Trồng trọt · Chăn nuôi · Thủy sản**   | Ba lĩnh vực; dùng chip lọc `Tất cả / Trồng trọt / Chăn nuôi / Thủy sản`; không dùng màu riêng cho từng lĩnh vực.                                                                       |
| **Khu vực (`SITE`)**                    | Luống/chậu/giàn/nhà màng/rẫy; chuồng/lồng/khu thả; ao/bể/bồn.                                                                                                                          |
| **Đơn vị sản xuất (`PRODUCTION_UNIT`)** | Cây/luống trồng (crop), đàn/lứa vật nuôi (livestock), lứa thả trong ao/bể (aqua). Đơn vị gắn nhật ký, kiểm tra, cửa sổ an toàn, thu hoạch.                                             |
| **Thời gian cách ly**                   | Chỉ dùng cho thuốc BVTV trên cây trồng: số ngày tối thiểu từ lần phun cuối đến khi thu hoạch.                                                                                          |
| **Thời gian ngưng thuốc**               | Dùng cho thuốc thú y/thủy sản: từ liều cuối đến khi giết mổ, lấy trứng/sữa, thu cá. Tách riêng cho thịt, trứng, sữa, thủy sản.                                                         |
| **Cửa sổ an toàn (`SAFETY_WINDOW`)**    | Khái niệm kỹ thuật bao trùm cả cách ly và ngưng thuốc; có `output_type` và `scope`.                                                                                                    |
| **Sổ đàn / Sổ ao**                      | Hồ sơ từng đàn vật nuôi hoặc ao: loài, số con, cân nặng, thức ăn, tiêm phòng, ngày tuổi/ngày nuôi, lịch sử sự kiện.                                                                    |
| **Thu hoạch / Xuất bán**                | Gộp "thu hoạch" rau với "xuất chuồng, bán" vật nuôi/cá trong cùng danh sách và cùng luồng kiểm tra trước thu hoạch/bán.                                                                |
| **Nhật ký sản xuất**                    | Dòng sự kiện của đơn vị sản xuất (tưới, bón, phun, thuốc thú y, tiêm phòng, cho ăn, cá chết, đo nước, thu trứng…). Tự sinh từ kiểm tra/nhắc việc hoặc ghi thủ công/giọng nói.          |
| **Kiểm tra trước hành động**            | Luồng 4 bước: chọn hành động → chọn đối tượng + vật tư + liều + thời điểm → Rule Engine đánh giá → kết quả `A Phù hợp / B Cần cân nhắc / C Không nên`.                                 |
| **Kết quả 3 mức**                       | Dùng đèn giao thông xuyên suốt: `A — Phù hợp / Được / An toàn`; `B — Cần cân nhắc / Cẩn thận / Cần chú ý`; `C — Không nên / Chưa nên`. Màu luôn đi kèm icon ✓ ! ✕ và một câu kết luận. |
| **Kho tri thức (`KNOWLEDGE_ITEM`)**     | Mục nội dung đã duyệt: quy trình, sâu bệnh, vật tư, thời vụ, thời tiết, giá, danh bạ, từ điển địa phương, kiến thức an toàn.                                                           |
| **Rule pack**                           | Gói quy tắc theo lĩnh vực `crop / livestock / aqua / cross`, có phiên bản riêng; lưu phiên bản vào mỗi `DECISION_CHECK`.                                                               |

---

## 4. Phạm vi, cây trồng – vật nuôi & phân kỳ

### 4.1 Trong phạm vi / Ngoài phạm vi

| Trong phạm vi                                                                          | Ngoài phạm vi (giai đoạn này)                                                    |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Hộ gia đình: vườn sau nhà, ban công/sân thượng, ruộng rẫy nhỏ, nhà màng nhỏ            | Trang trại công nghiệp, HTX, quản lý nhiều nhân công (B2B)                       |
| Rau màu ngắn ngày phổ biến (\~15 loại), mở rộng cây ăn trái/gia vị khi có dữ liệu vùng | Chứng nhận VietGAP/hữu cơ chính thức                                             |
| Gà/vịt/ngan/cút nhóm A (R1), cá ao/bể nước ngọt đơn giản (R2); nhóm B mở dần           | Nuôi tôm công nghiệp, lồng bè trên sông/biển, thủy sản xuất khẩu; lươn; trâu, bò |
| Đánh giá **sơ bộ** an toàn dựa trên lịch sử khai báo                                   | Xét nghiệm dư lượng thực tế; chẩn đoán xác định/kê đơn thay thú y                |
| Bán nhỏ lẻ: hồ sơ nguồn gốc QR (R3), chia sẻ qua Zalo                                  | Sàn thương mại điện tử, thanh toán, logistics                                    |
| Thú y: nhận biết sớm, cảnh báo đỏ, hướng dẫn cách ly & liên hệ thú y địa phương        | Điều trị thay thú y; tự gửi báo cáo dịch thay người dùng khi chưa có thỏa thuận  |

### 4.2 Cây trồng và vật nuôi

**Cây trồng giai đoạn đầu (~15 loại, theo dữ liệu vùng thí điểm):**

- **Rau ăn lá:** rau muống, cải ngọt, cải xanh, cải bẹ, mồng tơi, rau dền, rau ngót, xà lách, hành lá, rau thơm (húng, tía tô, kinh giới).
- **Rau ăn quả:** cà chua, dưa leo, mướp, bí, đậu đũa/đậu cô ve, ớt, khổ qua.
- Cây ăn trái/gia vị và cây khác: thêm dần theo vùng khi có quy trình, dữ liệu sâu bệnh và nhu cầu thực tế (R2/R3).

**Tiêu chí chọn vật nuôi "đơn giản, tự nuôi được":**

| Tiêu chí     | Câu hỏi kiểm tra                                                 |
| ------------ | ---------------------------------------------------------------- |
| Vốn          | Hộ bình thường có bỏ vốn được không (giống, chuồng)?             |
| Chuồng trại  | Có cần chuồng/ao phức tạp, điện, máy móc không?                  |
| Kỹ thuật     | Người chưa học kỹ thuật có nuôi được theo quy trình đơn giản?    |
| Rủi ro dịch  | Có dịch nguy hiểm khó kiểm soát ở quy mô hộ không?               |
| Mức phổ biến | Nhiều hộ nông thôn đang nuôi không?                              |
| Dữ liệu      | Đã có quy trình kỹ thuật, lịch tiêm phòng từ nguồn tin cậy chưa? |

| Nhóm                           | Vật nuôi                                                                                                   | Trạng thái trong tài liệu / mock                                                                                                                 |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A — Giai đoạn đầu**          | Gà ta/gà thả vườn (thịt, đẻ), vịt, ngan (vịt xiêm), chim cút · cá rô phi, cá trê, cá chép (ao nhỏ, bể bạt) | Cây + gia cầm nhóm A vào **R1**; cá nhóm A vào **R2** (quy tắc mục 4.4). Mock đã có màn 8.1–8.5 cho gà, cá rô phi, lợn.                          |
| **B — Mở rộng khi có dữ liệu** | Bồ câu, thỏ, dê · cá trắm cỏ, cá mè, ốc bươu đen, ếch · **lợn** (chờ pháp lý)                              | Lợn đang được mock dựng UI (Sổ đàn, Tiêm phòng, Thuốc thú y, Giá, Chi phí); phải chốt pháp lý + chuyên gia thú y trước khi mở thật `[Cần chốt]`. |
| **Chưa đưa vào**               | Trâu, bò · lươn, tôm, thủy đặc sản · trang trại công nghiệp · thú cưng                                     | Mock còn câu chữ "Ao nuôi cá, tôm" cần sửa thành "Ao, bể nuôi cá" nếu giữ phạm vi hiện tại `[Mock lệch chuẩn]`.                                  |

> Gia cầm có nguy cơ cúm gia cầm nhưng vẫn thuộc nhóm A vì hộ nào cũng nuôi; các quy tắc cảnh báo đỏ và hướng dẫn liên hệ thú y (`BR-LV-04`, `BR-LV-12`, `BR-LV-13`) **bắt buộc có từ R1**.

### 4.3 Định hướng đơn giản hóa & ánh xạ mock

| Tính năng                                                       | Quyết định                   | Cách làm cho nông hộ                                                                                                                        | Mock DS v2 / pha                                                                              |
| --------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Hỏi AI (chat)                                                   | **Giữ**                      | Giọng nói là chính, có nghe đọc; trả lời dựa kho tri thức đã duyệt + nguồn; hỏi gợi ý theo ngữ cảnh trang trại                              | 3.1–3.2, bottom sheet; R1                                                                     |
| Tạo/sửa dữ liệu bằng hội thoại (0-text)                         | **Bổ sung thành xương sống** | Người dùng nói/chụp/chạm; AI hiểu ý định, hỏi 1 câu/lượt có chip, xác nhận thẻ tóm tắt rồi lưu trọn gói; biểu mẫu vẫn là fallback           | Bổ sung cho 2.4–2.6, 3.1, 5.3, 5.4, 6.4, 8.4; chi tiết 7.11 & `docs/ke-hoach-ky-thuat.md`; R1 |
| Chẩn đoán qua ảnh                                               | **Giữ**                      | Chỉ nhận diện sâu bệnh/vật nuôi **có trong danh mục**; vật nuôi kèm bộ câu hỏi quan sát; độ tin cậy thấp không đưa phác đồ hóa học          | 3.3–3.7, 8.1; R1 (cây, gà), R2 (cá)                                                           |
| Đọc nhãn vật tư                                                 | **Giữ**                      | Kết quả gói gọn: _dùng cho cây/con nào · pha bao nhiêu cho 1 bình 16 lít / 1 sào · bao nhiêu ngày sau mới ăn/bán được_; cảnh báo độc cá/ong | 4.1, 8.2; R1                                                                                  |
| Kiểm tra trước khi dùng                                         | **Giữ**                      | 3 mức **Được / Cẩn thận / Không nên** + 1 câu lý do + phương án thay thế; tự ghi nhật ký & mở cửa sổ an toàn                                | 4.4–4.8, 8.2; R1                                                                              |
| Lịch & nhắc việc theo quy trình                                 | **Giữ**                      | Quy trình mẫu theo **cây/con × vùng**; tối đa 2–3 việc/ngày; gộp thông báo buổi sáng; thời tiết xấu thì đề xuất dời                         | 5.4, quy trình mẫu; R1                                                                        |
| Nhật ký                                                         | **Đơn giản hóa**             | Ghi bằng câu nói ("sáng nay phun thuốc X cho luống cải"), AI tách ô, người dùng bấm **Đúng**; hoặc tự ghi khi bấm "Đã làm"                  | 5.3, thêm nhật ký; R1                                                                         |
| Thời gian cách ly / ngưng thuốc                                 | **Giữ**                      | Đếm ngược "còn N ngày"; thông báo khi ăn/bán được; tách theo loại sản phẩm (thịt/trứng/sữa/cá)                                              | 6.1–6.2, 8.3; R1                                                                              |
| Kiểm tra trước thu hoạch / xuất bán                             | **Giữ**                      | 3 mức **An toàn / Cần chú ý / Chưa nên**; hiển thị mức đầy đủ dữ liệu; tách người lớn/nhóm nhạy cảm                                         | 6.3, 1; R1                                                                                    |
| Thời tiết + cảnh báo                                            | **Giữ**                      | Theo xã; cảnh báo đặc thù vùng (rét đậm, nắng nóng, mưa lớn, bão, hạn mặn) kèm việc nên làm; cảnh báo thiếu oxy ao buổi tối hôm trước       | 7.6; R1                                                                                       |
| Thời vụ – mùa vụ                                                | **Giữ**                      | "Tháng này (âm lịch) vùng mình trồng gì, thả gì"; trả lời nhanh "trồng gì kịp Tết?"                                                         | 7.7; R1/R2                                                                                    |
| Danh bạ khuyến nông/thú y xã                                    | **Thêm mới**                 | Lối thoát khi AI không có dữ liệu hoặc nghi dịch; nút gọi trực tiếp                                                                         | Chưa có màn riêng trong mock — cần bổ sung; R1                                                |
| Onboarding                                                      | **Đơn giản hóa**             | Wizard mock 5 bước bỏ qua được; 3 trường lõi trả lời bằng giọng nói; "Dùng ngay" không chặn                                                 | 2.1–2.6; R1                                                                                   |
| Thủy sản: đo pH, oxy, NH3…                                      | **Đơn giản hóa**             | Không bắt buộc đo. Dùng câu hỏi quan sát + thời tiết; nhập chỉ số/ảnh que test là tùy chọn                                                  | Màn 8.4 Sổ ao; R2 (đọc que test ảnh R3)                                                       |
| Cho ăn theo sinh khối, cân mẫu                                  | **Đơn giản hóa**             | Bảng lượng ăn theo tuần nuôi/cân mẫu; giảm/ngừng ăn khi nước xấu, rét                                                                       | Màn 8.4; R2                                                                                   |
| Tính liều theo mg/kg, m³, bình                                  | **Đơn giản hóa**             | Hiển thị bình 16 lít, sào/công, gốc/cây, lít nước cho N con, nắp/thìa; luôn kèm công thức                                                   | 4.1, 8.2, 5.3; R1                                                                             |
| Báo cáo sức khỏe, đánh giá rủi ro                               | **Đơn giản hóa**             | R1: tóm tắt tuần vài dòng có nghe đọc. R2: báo cáo tháng + điểm sức khỏe + rủi ro như mock                                                  | 5.5–5.6; R1/R2                                                                                |
| Giá nông sản, vật tư                                            | **Giữ có điều kiện**         | Giá chợ trong vùng — chỉ bật ở vùng có nguồn dữ liệu; cảnh báo ngưỡng giá                                                                   | 7.8; R2                                                                                       |
| Sổ thu chi                                                      | **Đơn giản hóa**             | Thay "Chi phí & năng suất": ghi tiền mua/bán bằng giọng nói/ảnh hóa đơn; xem lãi lỗ theo vụ/lứa; ẩn chỉ số phức tạp                         | 7.9; R2                                                                                       |
| Hồ sơ nguồn gốc QR                                              | **Hoãn**                     | Bật sau cho hộ có bán; trang công khai ghi rõ "tự khai báo", ẩn PII                                                                         | 6.5; R3                                                                                       |
| Kho vật tư                                                      | **Hoãn**                     | Danh sách vật tư đang có, hạn dùng, sắp hết; cảnh báo thuốc bị loại khỏi danh mục                                                           | 4.3; R2/R3                                                                                    |
| Thực đơn, dinh dưỡng                                            | **Hoãn**, giữ bài viết ngắn  | Giữ kiến thức an toàn khi ăn (không ăn con bệnh/chết, rửa rau, chờ hết cách ly); thực đơn đầy đủ theo mock để pha sau                       | 7.1–7.5; R2 bài viết, R3 thực đơn                                                             |
| Cộng đồng                                                       | **Hoãn**                     | Cần kiểm duyệt; lối thoát tạm thời là danh bạ khuyến nông; AI chưa chắc có thể gửi chuyên gia/cộng đồng theo pha                            | 7.10; R3                                                                                      |
| IoT, cảm biến, aquaponics, que test ảnh, gia súc lớn & sinh sản | **Hoãn**                     | Không phù hợp nhóm người dùng chính                                                                                                         | R3+                                                                                           |

### 4.4 Phân kỳ triển khai

| Đợt                      | Nội dung chính                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Mock tương ứng (tham chiếu thiết kế)                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **R1 — Thí điểm 1 vùng** | Back-office kho tri thức + quy trình duyệt (`M10`); onboarding 5 bước bỏ qua được + 3 câu lõi **hoặc khai báo bằng hội thoại 0-text**; "Dùng ngay"; hỏi AI giọng nói/ảnh theo KB; chẩn đoán cây & **gia cầm nhóm A**; chụp nhãn + kiểm tra trước dùng; nhắc việc theo quy trình vùng; nhật ký & tạo dữ liệu bằng hội thoại giọng nói/chip/1 chạm; cửa sổ an toàn + kiểm tra trước thu hoạch/bán (rau, gà, trứng); thời tiết + cảnh báo xã; danh bạ khuyến nông/thú y; **rau \~15 loại + gia cầm nhóm A** | Màn 2.1–2.6; màn 3.1–3.7 (cây); màn 4.1–4.8; màn 5.1–5.4; màn 6.1–6.3, 6.4; màn 7.6–7.7, 7.11 Cá nhân; màn 8.1–8.3, 8.5 cho gà |
| **R2**                   | Cá nhóm A (sổ ao, quan sát + thời tiết, cho ăn, không bắt đo); quy tắc VAC (`BR-X-*`); sổ thu chi; giá chợ vùng có dữ liệu; báo cáo sức khỏe tháng + rủi ro; mở thêm vùng; kho vật tư; lịch tiêm phòng mở rộng; thực đơn/dinh dưỡng mức cơ bản (bài viết + gợi ý đơn giản); lợn nhóm B nếu được chốt pháp lý                                                                                                                                                                                             | 5.5–5.6; 6.4–6.5 (một phần); 7.2–7.9; màn 8.4 sổ ao; 8.1 nấm thủy mi; 3.5–3.7 vật nuôi/cá                                      |
| **R3**                   | Vật nuôi nhóm B còn lại; hồ sơ nguồn gốc QR; cộng đồng; nhắc qua Zalo/SMS nếu chốt; cảnh báo dịch tự động nếu có nguồn; aquaponics; đọc que test nước bằng ảnh; IoT/cảm biến; thực đơn đầy đủ như mock                                                                                                                                                                                                                                                                                                   | 6.5; 7.1–7.5; 7.10; các phần nâng cao                                                                                          |

> **Lưu ý:** Mock DS v2 đã vẽ sẵn nhiều màn R2/R3 (QR 6.5, thực đơn 7.1–7.5, cộng đồng 7.10, lợn, ao cá). Đây là tài sản thiết kế tham chiếu; khi triển khai R1 khóa tính năng theo phạm vi, tránh "lộ" màn chưa có dữ liệu/kiểm duyệt.

### 4.5 Ngoài phạm vi / không hứa hẹn

- Không kết luận thay thế xét nghiệm dư lượng hay chẩn đoán thú y; luôn kèm miễn trừ.
- Không tự động gửi báo cáo dịch thay người dùng khi chưa có thỏa thuận với cơ quan thú y.
- Không bán vật tư/khuyến nghị theo hoa hồng làm mất tính trung lập (mô hình kinh doanh cần chốt).
- Không cung cấp phác đồ điều trị bằng kháng sinh để phòng bệnh/tăng trưởng; không gợi ý hoạt chất cấm.
- Không trình bày trang QR như chứng nhận; không tuyên bố chữa bệnh trong nội dung dinh dưỡng.

---

## 5. Onboarding & hồ sơ trang trại

### 5.1 Luồng bắt đầu

```mermaid
flowchart TD
    A["Splash → Giới thiệu 3 màn → Đăng nhập SĐT + OTP"] --> B{"Chọn cách bắt đầu"}
    B -->|Dùng ngay| C["Trang chủ chưa khai báo"]
    B -->|Khai báo trang trại| D["Wizard 5 bước (mỗi bước bỏ qua được)"]
    D --> D1["Bước 1 · Vị trí: Tỉnh/Xã hoặc GPS"]
    D1 --> D2["Bước 2 · Loại hình sản xuất (chọn nhiều)"]
    D2 --> D3["Bước 3 · Cây trồng / vật nuôi đang có"]
    D3 --> D4["Bước 4 · Chi tiết theo từng loại"]
    D4 --> D5["Bước 5 · Mục tiêu & người cần chú ý"]
    D5 --> E["Hoàn tất → tạo lịch 30 ngày đầu → Trang chủ cá nhân hóa"]
    C --> F["Hỏi AI / chụp ảnh / đọc nhãn / kiểm tra trước dùng"]
    F --> G{"AI cần ngữ cảnh?"}
    G -->|Có| H["Hỏi ngắn tối đa 2 câu: cây/con gì, nuôi/trồng bao lâu"]
    H --> I["Trả lời ngay + gợi ý lưu vào Trang trại"]
    I -->|Đồng ý| D4
    G -->|Không| J["Trả lời chung + gợi ý khai báo khi cần cá nhân hóa"]
```

**Khai báo bằng hội thoại (0-text):** ngoài wizard 5 bước, người dùng có thể bấm "Khai báo bằng giọng nói" hoặc nói ngay trong Trợ lý AI. Hệ thống dùng chung luồng 7.11: hiểu câu nói → điền sẵn thông tin suy ra từ ngữ cảnh (trang trại, vị trí, ngày) → chỉ hỏi những gì còn thiếu/mơ hồ bằng câu ngắn, chip chọn nhanh và giọng nói → hiển thị thẻ xác nhận → lưu trọn gói khu vực/cây-đàn/nhật ký/nhắc việc. Wizard chỉ là cách xem/sửa các ô đã được điền sẵn; nếu hội thoại đã đủ dữ liệu, wizard được rút gọn thành một thẻ xác nhận. Nếu chưa có vị trí, hỏi một lần bằng nút "Dùng vị trí hiện tại" hoặc chọn Tỉnh/Xã; không tạo trang trại chính thức khi thiếu vị trí.

### 5.2 Nội dung 5 bước (đối chiếu mock DS v2)

| Bước                    | Nội dung bắt buộc theo mock                                                                                                                                                                                                                                                         | Yêu cầu bổ sung khi build                                                                                                                                                                                                                                                       | Ghi chú dữ liệu                                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 1 — Vị trí              | "Trang trại của cô ở đâu?"; nút vị trí hiện tại; chọn thủ công; hiện vùng khí hậu & mùa vụ (mock: Uy Nỗ, Đông Anh → Đồng bằng Bắc Bộ)                                                                                                                                               | **Bỏ dòng "Quận/Huyện"** `[Mock lệch chuẩn]`; chỉ Tỉnh/Thành phố + Xã/Phường; GPS xin quyền, chỉ lưu tỉnh/xã + tọa độ làm tròn; cho phép ghi đè vùng ở cấp xã                                                                                                                   | `FARM.commune_code`, `province_code`, `region_code`, `lat_round`, `lng_round`                             |
| 2 — Loại hình sản xuất  | Chọn nhiều: Vườn sau nhà · Ban công/sân thượng · Ruộng/rẫy · Nhà màng · Chăn nuôi · Ao nuôi cá \["tôm" cần sửa\]                                                                                                                                                                    | Sửa copy "Ao, bể nuôi cá"; nếu chọn ≥ 2 lĩnh vực → tự bật chế độ VAC/"Hôm nay" gộp; nếu chọn "Chăn nuôi" → bước 3/4 hỏi loài, mục đích, số con, ngày tuổi; nếu chọn "Ao/bể" → hỏi loại ao, diện tích, độ sâu nước trung bình, sục khí                                           | `HOUSEHOLD_PROFILE.mode` tự suy ra: chỉ trồng / chỉ nuôi / cả hai                                         |
| 3 — Cây trồng, vật nuôi | Ô tìm kiếm; "Chụp ảnh để AI nhận diện cây"; chip phổ biến theo vùng (mock: cải ngọt, cà chua, dưa leo, rau muống, xà lách, ớt, bắp cải, dâu tây, bưởi, gà ta, lợn, cá rô phi, cá trắm cỏ…); "Cây khác"                                                                              | Danh sách chip phải lọc theo vùng + pha (R1: rau nhóm 3.3 + gà; ẩn lợn/tôm nếu chưa mở); cho phép bỏ qua nếu chưa biết                                                                                                                                                          | Chọn ra `PRODUCTION_UNIT` nháp; tối thiểu 1 đơn vị nếu muốn cá nhân hóa                                   |
| 4 — Chi tiết từng loại  | Mock hiện chỉ có trường cây: diện tích/số gốc, ngày gieo trồng, giai đoạn (AI gợi ý "sắp thu hoạch" theo số ngày), đơn vị m²                                                                                                                                                        | **Bổ sung trường có điều kiện** cho đàn (loài, mục đích thịt/trứng/sữa/giống, số con, ngày tuổi hoặc ngày nhập, vắc-xin đã tiêm nếu có) và ao/bể (loại ao/bể, diện tích, độ sâu nước TB → tự tính thể tích, sục khí, lứa thả: loài, ngày thả, số lượng/cỡ giống)                | Mỗi loại 1 form riêng; hiển thị tiến độ "Mục 2/10"; lưu ngày bắt đầu để tính ngày tuổi/ngày nuôi tự động  |
| 5 — Mục tiêu            | Chọn nhiều mục tiêu (mã chuẩn): Tự cung tự cấp (`family_food`) · Bán ra thị trường (`market_sale`) · Sản xuất an toàn (`safe_produce`) · Tiết kiệm chi phí (`cost_saving`). Chọn người cần chú ý: Trẻ nhỏ (`children`) · Người cao tuổi (`elderly`) · Phụ nữ mang thai (`pregnant`) | "Sản xuất an toàn"/hữu cơ chỉ là **ưu tiên gợi ý biện pháp sinh học**, không hiển thị/không ngụ ý chứng nhận; nhóm người cần chú ý lưu vào hộ gia đình để tăng độ chặt cảnh báo & gợi ý ngày chờ; enum/label dùng chung từ `shared/household-profile` (§12.1 kế hoạch kỹ thuật) | Mục tiêu → trọng số gợi ý + thời gian cách ly/khuyến cáo nhạy cảm; người cần chú ý → cờ cảnh báo chặt hơn |

**Hoàn tất:** màn 2.6 hiển thị "Trang trại của cô Lan đã sẵn sàng", tổng số cây/con, vị trí, các việc AI đã tạo trong 30 ngày đầu (mock: tưới luống cải 16/12 17:00; phun sát trùng chuồng lợn 17/12; nhỏ vắc-xin Newcastle cho gà 18/12 07:30) → điều hướng "Xem lịch chăm sóc" / "Về Trang chủ". Chỉ tạo lịch cho đơn vị có quy trình mẫu đã duyệt của vùng.

### 5.3 Quy tắc onboarding (tóm tắt; danh mục đầy đủ ở 8.1)

| Mã                         | Nội dung                                                                                                                                                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-OB-01                   | Mọi bước wizard (trừ ràng buộc tối thiểu 1 đơn vị sản xuất khi đã chọn "Khai báo") đều có thể bỏ qua; bổ sung sau tại Trang trại.                                                                                                  |
| BR-OB-02                   | Vị trí lấy GPS hoặc chọn **Tỉnh/Xã** (2 cấp); chỉ lưu mức cần thiết + tọa độ làm tròn; dùng cho thời tiết, thời vụ, dữ liệu vùng.                                                                                                  |
| BR-OB-03                   | Hồ sơ tối thiểu để kích hoạt cá nhân hóa = **vị trí + 1 đơn vị sản xuất** (loại cây/con + ngày trồng/thả hoặc giai đoạn ước lượng). Với người mới, 3 câu lõi: xã nào · trồng/nuôi gì · quy mô & từ khi nào.                        |
| BR-OB-04                   | "Dùng ngay": AI chỉ hỏi tối đa 2 câu để lấy ngữ cảnh trước khi trả lời; không chặn câu trả lời.                                                                                                                                    |
| BR-OB-05                   | Mục tiêu quyết định trọng số gợi ý: ăn sạch gia đình → sinh học + cảnh báo cách ly chặt; tăng năng suất → lịch bón/chi phí; có bán → gợi ý hồ sơ nguồn gốc khi mở R3; hữu cơ → ưu tiên biện pháp sinh học (không phải chứng nhận). |
| BR-OB-06                   | Hồ sơ tối thiểu để cá nhân hóa: vị trí + **1 đơn vị sản xuất bất kỳ** (cây, đàn hoặc lứa cá).                                                                                                                                      |
| BR-OB-07                   | Ngày tuổi/ngày nuôi tự tăng mỗi ngày; người dùng chỉ khai báo một lần (ngày tuổi hiện tại hoặc ngày nhập + ngày tuổi khi nhập).                                                                                                    |
| BR-OB-08                   | Hộ có ≥ 2 lĩnh vực → bật chế độ "Hôm nay" gộp việc, cảnh báo cả vườn – chuồng – ao; chip lĩnh vực trên Trang chủ/Trang trại/Nhật ký/Lịch/Sổ đàn.                                                                                   |
| BR-OB-09 `[Chuẩn hóa mới]` | Nhóm người cần chú ý (trẻ nhỏ, người cao tuổi, phụ nữ mang thai) lưu trong hồ sơ hộ; dùng để nâng cảnh báo, hiển thị tách ngày dùng an toàn cho người lớn/nhóm nhạy cảm và ưu tiên biện pháp sinh học.                             |
| BR-OB-10 `[Chuẩn hóa mới]` | UI giữ wizard 5 bước theo mock nhưng cho phép nhảy bước/bỏ qua; "Dùng ngay" không bắt buộc khai báo; mọi bước hỗ trợ nhập bằng giọng nói/chụp ảnh khi có thể.                                                                      |

**Quy tắc vận hành khác:**

- Đăng nhập: SĐT + OTP (giới hạn gửi lại, chống spam); mock có Zalo/Google/Apple — kênh phụ `[Cần chốt]`.
- Nhiều trang trại/khu vực: mock Plus cho 5 trang trại, bản miễn phí 1; R1 chỉ cần 1 trang trại/hộ, kiến trúc cho phép nhiều `FARM` từ đầu; thành viên hộ cùng ghi nhật ký (mock "Chú Hùng") cần phân quyền tối giản (chủ hộ/thành viên).
- Hộ khai báo cả vườn + chuồng + ao: `HOUSEHOLD_PROFILE.mode` tự suy ra, không bắt người dùng tự chọn chế độ.

---

## 6. Kho tri thức, AI & dữ liệu theo vùng

### 6.1 Nguyên tắc trả lời (Đ2) & luồng xử lý

- AI **chỉ được trả lời dựa trên mục tri thức đã duyệt và còn hiệu lực** trong kho tri thức của hệ thống. Kiến thức chung của mô hình chỉ dùng để hiểu câu hỏi, hỏi lại, diễn đạt dễ hiểu.
- **Thuốc, liều, thời gian cách ly/ngưng thuốc, lịch tiêm phòng, kết luận an toàn** chỉ lấy từ dữ liệu có cấu trúc (CSDL vật tư, quy trình, quy tắc) — không bao giờ do LLM tự sinh.
- Mỗi câu trả lời có phần **"Nguồn"**: tên nguồn, phạm vi vùng áp dụng, ngày cập nhật/phiên bản.
- Ba trường hợp trả lời: **(a) Có dữ liệu** → trả lời + nguồn; **(b) Có một phần** → trả lời phần có, nói rõ phần chưa có; **(c) Không có** → "Hệ thống chưa có thông tin về việc này" + gợi ý danh bạ khuyến nông/thú y xã + ghi nhận câu hỏi vào danh sách bổ sung dữ liệu.
- Chẩn đoán ảnh chỉ trả về sâu bệnh/vật nuôi **có trong danh mục**, mỗi loại gắn với một mục tri thức về biện pháp xử lý. Ngoài danh mục hoặc dưới ngưỡng tin cậy → xử lý như trường hợp (c) hoặc liệt kê khả năng + không phác đồ hóa học.
- Ưu tiên dữ liệu vùng và nêu rõ đang dùng dữ liệu cấp nào (`xã → tỉnh → vùng → toàn quốc`); chỉ dùng mục **Đã duyệt** và **còn hiệu lực**.
- Lưu vết mỗi câu trả lời: câu hỏi, vùng, các mục tri thức đã dùng (mã + phiên bản), loại trả lời (a/b/c), phản hồi người dùng → phục vụ kiểm tra khiếu nại và cải thiện.

```mermaid
flowchart TD
    Q["Câu hỏi: giọng nói / chữ / ảnh"] --> P["Hiểu câu hỏi: cây/con gì, vấn đề gì<br/>chuẩn hóa tên địa phương → tên chuẩn"]
    P --> C{"Đủ thông tin?"}
    C -->|Thiếu| ASK["Hỏi lại tối đa 2 câu đơn giản"]
    ASK --> P
    C -->|Đủ| CTX["Lấy ngữ cảnh hộ: xã → vùng, đơn vị đang có, giai đoạn, nhật ký gần đây"]
    CTX --> R["Tìm mục tri thức Đã duyệt & còn hiệu lực<br/>theo đối tượng × chủ đề × giai đoạn × vùng"]
    R --> F{"Kết quả tìm"}
    F -->|Có| A1["Rule Engine kiểm tra phần an toàn nếu có<br/>AI diễn đạt: kết luận 1 dòng + tối đa 3 bước + nguồn"]
    F -->|Một phần| A2["Trả lời phần có + nói rõ phần chưa có"]
    F -->|Không có| A3["Chưa có thông tin + danh bạ khuyến nông/thú y<br/>+ ghi vào danh sách câu hỏi chưa có dữ liệu"]
    A1 --> OUT["Hiển thị + nghe đọc + Hữu ích / Không đúng"]
    A2 --> OUT
    A3 --> OUT
```

**Ý định ghi dữ liệu vs hỏi tư vấn:** khi câu người dùng vừa hỏi vừa chứa thông tin cần lưu (vd: _"Hôm nay tôi vừa trồng 1 luống rau cải"_ hay _"Sáng nay phun AbaGreen cho bắp cải"_), hệ thống tách hai nhánh: (1) nếu có câu hỏi an toàn/kiến thức → trả lời theo quy tắc kho tri thức + bộ quy tắc nghiệp vụ trước; (2) phần tạo dữ liệu → mở phiên hội thoại, tạo bản nháp có cấu trúc, hỏi bổ sung và chỉ lưu sau xác nhận. Với hành động phun/bón/dùng thuốc/tiêm, **không** ghi thẳng nhật ký từ câu nói: phải đi qua luồng đọc nhãn/kiểm tra trước hành động và xác nhận sản phẩm, liều, thời điểm. Chi tiết luồng hội thoại 7.11; quy tắc `BR-CV-*` 8.4; AI không được tự lưu hoặc tự điền thuốc/liều/PHI.

### 6.2 Nhóm dữ liệu trong kho tri thức

| Nhóm dữ liệu             | Nội dung                                                                                                                                                                                                                                                             | Dạng                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Quy trình kỹ thuật       | Trồng từng loại rau; nuôi từng loài theo tuần tuổi/tuần nuôi; theo vùng                                                                                                                                                                                              | Có cấu trúc (mốc công việc) + văn bản |
| Sâu bệnh, dịch bệnh      | Tên chuẩn + tên địa phương, triệu chứng, ảnh mẫu, biện pháp ưu tiên không hóa chất, mức nguy hiểm                                                                                                                                                                    | Có cấu trúc + văn bản                 |
| Vật tư                   | Thuốc BVTV, phân bón, thuốc thú y, vắc-xin, thức ăn, hóa chất xử lý ao: hoạt chất + hàm lượng, đối tượng đăng ký, liều + đơn vị, cách ly/ngưng thuốc theo loại sản phẩm, chống chỉ định (đang đẻ/cho sữa), độc với cá/ong, số đăng ký, hạn dùng, trạng thái danh mục | Có cấu trúc                           |
| Thời vụ                  | Lịch gieo trồng, thả nuôi theo vùng (âm lịch/dương lịch)                                                                                                                                                                                                             | Có cấu trúc                           |
| Thời tiết                | Dự báo theo xã; ngưỡng cảnh báo theo cây/con                                                                                                                                                                                                                         | Dữ liệu ngoài + quy tắc               |
| Giá                      | Giá chợ theo vùng                                                                                                                                                                                                                                                    | Dữ liệu ngoài, bật theo vùng          |
| Danh bạ                  | Khuyến nông, thú y, đại lý theo xã                                                                                                                                                                                                                                   | Có cấu trúc                           |
| Từ điển địa phương       | Tên gọi cây, con, sâu bệnh, đơn vị đo theo vùng                                                                                                                                                                                                                      | Có cấu trúc                           |
| Kiến thức an toàn khi ăn | Bài viết ngắn đã duyệt, thực đơn/dinh dưỡng (R2/R3)                                                                                                                                                                                                                  | Văn bản/cấu trúc                      |

**Dữ liệu tham chiếu cần xây/mua:** danh mục cây trồng + giai đoạn; danh mục loài & giống + đường tăng trưởng chuẩn; CSDL thuốc BVTV & phân bón; thuốc thú y, vắc-xin, thuốc/hóa chất thủy sản kèm danh mục cấm & thời gian ngưng thuốc; template lịch tiêm phòng/chăm sóc; ngưỡng chỉ số nước theo loài; danh sách bệnh nguy hiểm & triệu chứng cảnh báo; quy trình trồng mẫu; lịch thời vụ theo vùng; danh bạ khuyến nông/thú y; dinh dưỡng & công thức món ăn (pha sau); giá nông sản/vật tư; nguồn cảnh báo dịch (nếu mở R3).

### 6.3 Quản trị kho tri thức (Back-office M10) & vòng phản hồi

```mermaid
stateDiagram-v2
    [*] --> Nhap: Biên tập viên nhập / nhập từ nguồn
    Nhap --> ChoDuyet: Gửi duyệt
    ChoDuyet --> Nhap: Chuyên gia trả lại
    ChoDuyet --> DaDuyet: Chuyên gia duyệt
    DaDuyet --> HetHieuLuc: Hết hạn / có phiên bản mới / vật tư bị loại khỏi danh mục
    DaDuyet --> ChoDuyet: Rà soát định kỳ
    HetHieuLuc --> [*]
```

- Vai trò: **Biên tập viên** (nhập liệu) · **Chuyên gia** nông học/thú y/thủy sản (duyệt đúng lĩnh vực) · **Quản trị** (phân quyền, cấu hình vùng). Người nhập không tự duyệt bài của mình.
- Mỗi mục tri thức có: đối tượng (cây/con), chủ đề, giai đoạn, phạm vi vùng, nguồn, ngày hiệu lực, ngày rà soát tiếp theo, người duyệt, phiên bản, trạng thái.
- Vật tư bị loại khỏi danh mục được phép → các mục liên quan tự chuyển **Hết hiệu lực**; người dùng đã ghi dùng vật tư đó gần đây nhận thông báo.
- **Danh sách câu hỏi chưa có dữ liệu** gom theo chủ đề × vùng × số lần hỏi → ưu tiên bổ sung dữ liệu.
- Phản hồi "Không đúng" từ người dùng → đưa mục tri thức liên quan vào hàng đợi rà soát; cảm biến nguồn/cập nhật phải lưu `DATA_SOURCE` và giấy phép/hợp đồng sử dụng nếu có.

### 6.4 Tư vấn theo khu vực (Đ3)

- Từ 01/07/2025 Việt Nam dùng chính quyền địa phương **2 cấp tỉnh – xã**, không còn cấp huyện. Vị trí của hộ lưu theo **tỉnh + xã** (và tọa độ làm tròn nếu cho phép GPS).
- Tỉnh/xã được gom vào **vùng dữ liệu** để dùng chung thời vụ, khí hậu, quy trình. Danh sách vùng và bảng ánh xạ tỉnh → vùng là **dữ liệu cấu hình** trong back-office, không hard-code. Sau sáp nhập, một số tỉnh trải qua nhiều kiểu địa hình/khí hậu → cho phép **ghi đè vùng ở cấp xã**.
- Thứ tự ưu tiên dữ liệu:

```
Dữ liệu của xã → của tỉnh → của vùng → toàn quốc → (không có) trường hợp BR-KB-04c
```

- Dữ liệu theo **vị trí đã khai báo của trang trại**, không theo vị trí điện thoại lúc hỏi. Chưa khai báo → dùng vị trí hiện tại (nếu cho phép) hoặc hỏi "Nhà ở xã nào?".
- Khi chỉ có dữ liệu toàn quốc, câu trả lời ghi rõ: _"Đây là hướng dẫn chung, chưa có hướng dẫn riêng cho vùng mình."_
- Mỗi vùng có **mức độ phủ dữ liệu** theo nhóm tính năng (quy trình, sâu bệnh, thời vụ, giá, danh bạ). Tính năng nào vùng chưa có dữ liệu thì ẩn hoặc chuyển sang dữ liệu cấp trên kèm ghi chú, không hiển thị nội dung trống.
- Ra mắt theo **vùng thí điểm** có dữ liệu đầy đủ; người dùng ngoài vùng vẫn dùng được với dữ liệu toàn quốc và được thông báo.
- Nội dung thay đổi theo vùng: thời vụ (vụ đông, rét miền Bắc vs mùa mưa/khô miền Nam), cảnh báo thời tiết (rét đậm, nồm ẩm, nắng nóng/gió Tây khô nóng, bão lũ, hạn mặn), sâu bệnh theo mùa, giống khuyến cáo, đơn vị diện tích (**sào Bắc Bộ 360 m² · sào Trung Bộ 500 m² · công Nam Bộ thường 1.000 m²**, cấu hình), tên gọi địa phương (ngan ↔ vịt xiêm, ngô ↔ bắp, lợn ↔ heo, bí đỏ ↔ bí rợ, dứa ↔ thơm), giá, danh bạ, cảnh báo dịch (nếu có nguồn).
- **Từ điển địa phương:** tên chuẩn + tên địa phương; AI chuẩn hóa về tên chuẩn khi tìm dữ liệu, hiển thị tên quen dùng ở vùng khi trả lời (kèm tên chuẩn trong ngoặc nếu cần). Đơn vị diện tích hiển thị theo vùng; liều pha luôn quy về **bình 16 lít** hoặc **lít nước uống cho N con**.

### 6.5 Chính sách độ tin cậy chẩn đoán & cảnh báo đỏ

- Chẩn đoán ảnh trả về danh sách khả năng + độ tin cậy. Chính sách đề xuất `[còn chờ chuyên gia chốt]`: ngưỡng cao `T_high = 0,80`, ngưỡng thấp `T_low = 0,50`, biên tối thiểu giữa top-1/top-2 `Δ_min = 0,15` (chi tiết công thức mục 10.4).
  - `p1 ≥ T_high` và `p1 − p2 ≥ Δ_min`: hiển thị kết quả chính + phác đồ IPM đầy đủ (hóa học vẫn phải qua kiểm tra trước hành động); kèm các khả năng khác nếu có.
  - `T_low ≤ p1 < T_high` hoặc biên hẹp: hiển thị top 2–3 khả năng, **không đưa phác đồ hóa học**; đề nghị chụp thêm/hỏi chuyên gia; ưu tiên biện pháp an toàn.
  - `p1 < T_low`: màn "AI chưa chắc chắn" — chỉ nêu khả năng, không đưa thuốc/liều; lối thoát chuyên gia/cộng đồng/danh bạ.
- Với **vật nuôi/cá**, cảnh báo đỏ theo dấu hiệu dịch nguy hiểm/tỷ lệ chết vượt ngưỡng có hiệu lực **trước** độ tin cậy mô hình ảnh: không đưa phác đồ điều trị; hướng dẫn cách ly, vệ sinh, liên hệ thú y (`BR-LV-04`, `BR-LV-12`, `BR-LV-13`).
- Mọi kết quả chẩn đoán lưu lịch sử của đơn vị sản xuất, cho phép người dùng đánh giá _Đúng/Sai/Hữu ích/Không đúng_ → đưa vào hàng đợi rà soát và cải thiện mô hình.
- Chẩn đoán mất mạng: lưu ảnh vào hàng đợi, phân tích khi có mạng, thông báo kết quả; không chặn người dùng tiếp tục dùng các phần khác.
- Không gợi ý hoạt chất cấm hoặc ngoài danh mục được phép trong bất kỳ nhánh nào, kể cả khi người dùng hỏi trực tiếp; gợi ý hóa học phải kèm thời gian cách ly và cảnh báo nếu cây/con sắp thu hoạch/xuất bán so với ngày dự kiến.

---

## 7. Luồng nghiệp vụ lõi

### 7.1 Trang chủ, điều hướng, trợ lý AI & thông báo

**Cấu trúc Trang chủ theo mock DS v2 (từ trên xuống):**

1. **Header + ô hỏi nhanh:** lời chào theo người dùng, vị trí xã (mock: "Đông Anh, Hà Nội"), ô "Hỏi NomoGreen: cây, gà, lợn, cá…" mở Trợ lý AI bottom sheet; hỗ trợ gõ/nói/chụp ảnh.
2. **Thẻ "Trang trại của tôi":** tên trang trại, mô tả "Vườn · chuồng · ao sau nhà", điểm sức khỏe trang trại (mock 82/100 — Tốt), thời tiết hiện tại (nhiệt độ, độ ẩm, khả năng mưa), số lượng tóm tắt ("6 loại cây · 46 con · 1 ao cá"), chip lọc lĩnh vực nếu có nhiều lĩnh vực, banner cảnh báo thời tiết kèm CTA xem chi tiết (mock: mưa lớn chiều mai 80% → hoãn phun thuốc, khơi rãnh ao).
3. **Tiện ích:** lưới shortcut tùy chỉnh (mock tối đa 11 ô hiển thị trên Trang chủ, kéo-thả đổi thứ tự, nút "Tất cả" mở thư viện tiện ích chia nhóm Trồng trọt / Chăn nuôi & thủy sản / An toàn thực phẩm / Sức khỏe & dinh dưỡng / Thị trường & quản lý / Cộng đồng).
4. **Việc cần làm hôm nay:** 2–3 việc theo quy trình, sắp theo giờ, có chip lĩnh vực; mỗi việc gồm giờ, đối tượng, hành động, ghi chú lý do; việc bón/phun/dùng thuốc có nút "Kiểm tra với AI" thay vì cho ghi thẳng; trạng thái đã làm có giờ.
5. **Sắp thu hoạch, xuất bán:** danh sách gộp rau + gà + lợn + trứng + cá; mỗi dòng hiển thị trạng thái (An toàn / Đang cách ly còn N ngày / Ngưng thuốc đến ngày… / Chưa nên), đối tượng và 2 chỉ số chính (ví dụ ngày an toàn, sản lượng dự kiến/trứng ngày). Đây là điểm chạm của "Bao giờ ăn được, bán được?".
6. **Khối kiến thức & tiện ích khác:** "Ăn rau an toàn" (giải thích thời gian cách ly), "Thời vụ" theo tháng/vùng, "Món ngon từ vườn nhà" (R2/R3), "Cộng đồng đang bàn" (R3).
7. **Bottom navigation 5 tab:** `Trang chủ · Trang trại · Trợ lý AI (nút giữa nổi bật) · Cộng đồng · Cá nhân`.

**Biến thể chưa khai báo trang trại:** thẻ Trang trại đổi thành CTA "Khai báo vườn, chuồng, ao để AI tư vấn chính xác hơn" (mất khoảng 2 phút · 5 bước, có nút "Bắt đầu khai báo"); các tiện ích "Dùng ngay" (chẩn đoán, đọc nhãn, kiểm tra trước dùng, hỏi AI) vẫn hoạt động; AI hỏi tối đa 2 câu ngữ cảnh; việc hôm nay/ăn được gợi ý từ dữ liệu người dùng vừa hỏi nếu họ lưu cây/con tạm.

**Trợ lý AI bottom sheet:**

- Mở từ mọi màn hình, mang ngữ cảnh màn hình hiện tại (đang xem cây nào, đàn nào, ao nào, vật tư nào) và hiển thị "Đang tư vấn cho: [Trang trại]" (mock: Vườn nhà cô Lan).
- Gợi ý câu hỏi theo 3 lĩnh vực (mock: lá cà chua bị vàng? gà đi phân lẫn máu là bệnh gì? phun thuốc hôm nay được không? cá nổi đầu buổi sáng phải làm sao? lợn bao giờ xuất chuồng được? dưa leo ăn được chưa?).
- Công cụ nhanh trong sheet: Chụp chẩn đoán · Đọc nhãn vật tư · Kiểm tra trước khi dùng thuốc/phun/bón.
- Hỗ trợ giọng nói tiếng Việt đa giọng vùng miền; hiển thị "Đang nghe…" và thời gian; lịch sử hỏi đáp tìm kiếm được, gắn theo cây/con/ao; câu trả lời có nguồn, nghe đọc, phản hồi Hữu ích/Không đúng.
- Câu trả lời chuẩn theo form: kết luận 1 dòng + tối đa 3 bước/lý do + nguồn; nếu có ảnh thì kèm nhãn "Ảnh ..." và mức tin cậy.

**Thông báo:**

- Nhóm: Nhắc lịch (xanh dương), Cảnh báo (đỏ), Cộng đồng (xanh lá), An toàn/cách ly (vàng/xanh); có bộ lọc theo tab/loại, đếm chưa đọc, "Đọc hết".
- Nội dung mock mẫu: dưa leo còn 3 ngày cách ly — chưa nên thu hoạch; uống thuốc cầu trùng ngày 1/2 cho gà; nước ao 17°C cá kém ăn; hoãn phun thuốc luống cải; tưới cải ngọt 17:00; chuyên gia đã trả lời; bón NPK cho cà chua cần kiểm tra AI; còn 3 ngày ngưng thuốc lợn.
- Thông báo an toàn (hết cách ly, cảnh báo thời tiết nguy hiểm, cảnh báo dịch) được ưu tiên; gom nhắc việc cùng ngày thành **1 thông báo buổi sáng** (cấu hình được giờ); tôn trọng giờ yên lặng; không gửi thông báo hết cách ly trước thời điểm an toàn thực tế (xem 12.4).
- Offline: việc đã xem/lịch/nhật ký/cách ly vẫn mở được; hành động ghi nhật ký, xác nhận đã làm lưu hàng đợi đồng bộ khi có mạng; ảnh chẩn đoán chờ mạng.

### 7.2 Chẩn đoán cây trồng qua ảnh (M3)

```mermaid
flowchart TD
    A["Chụp ảnh lá/quả/thân (khung camera hướng dẫn)"] --> B["Xem lại ảnh: đủ sáng / rõ nét / thấy vết bệnh"]
    B --> C{"Kiểm tra chất lượng ảnh"}
    C -->|Mờ/tối/xa| E1["Màn ảnh chưa rõ → hướng dẫn chụp lại 15–20 cm, đủ sáng, giữ chắc tay"]
    C -->|OK| D["Đang phân tích (hiển thị bước: nhận diện cây → triệu chứng → đối chiếu dữ liệu bệnh)"]
    D --> F{"Độ tin cậy & chính sách"}
    F -->|Cao| G["Kết quả chẩn đoán: tên sâu/bệnh + tên khoa học + tin cậy %"]
    F -->|Trung bình| E2["Top 2–3 khả năng + khuyến cáo an toàn, không phác đồ hóa học"]
    F -->|Thấp| E3["AI chưa chắc chắn: liệt kê khả năng + chuyên gia/cộng đồng"]
    D -->|Mất mạng| E4["Lưu ảnh vào hàng đợi, báo khi có mạng"]
    G --> H["Biện pháp theo IPM: 1 canh tác/thủ công → 2 sinh học → 3 hóa học (nếu cần)"]
    H --> I["Kiểm tra vật tư đang có / kiểm tra trước khi phun"]
    H --> J["Đặt nhắc theo dõi sau 3–5 ngày"]
    H --> K["Lưu vào nhật ký đơn vị sản xuất"]
```

**Nội dung bắt buộc của kết quả chẩn đoán (màn 3.5):**

- Tên sâu/bệnh (và tên khoa học nếu có), ảnh mẫu/đối chiếu, **mức tin cậy %**, mức độ nghiêm trọng + tốc độ lây lan, dấu hiệu AI nhận thấy.
- Biện pháp theo thứ tự ưu tiên **IPM**: (1) canh tác/thủ công, (2) sinh học, (3) hóa học — chỉ gợi ý hoạt chất trong danh mục được phép và có đăng ký cho nhóm cây đó; kèm liều, bảo hộ, thời gian cách ly; nếu cây sắp thu hoạch thì cảnh báo ngày thu hoạch tối thiểu (mock 3.5: "Cách ly 7 ngày. Phun hôm nay → thu hoạch từ 23/12" — `[Mock lệch chuẩn]`, với hôm nay 15/12 phải là 22/12).
- Danh sách "kết quả khác có thể" kèm % (ví dụ mock: đốm vòng 41%, đốm lá 18%) khi có nhiều khả năng.
- Nút hành động: _Kiểm tra trước khi phun_ · _Lưu vào nhật ký_ · _Hỏi chuyên gia/cộng đồng_. Luôn kèm miễn trừ "Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng."
- **Nhận diện cây (3.6):** nhận diện loài → gợi ý thêm vào trang trại; hiển thị giai đoạn ước đoán (cây con/sinh trưởng/ra hoa/đậu quả/thu hoạch) kèm khoảng ngày sau trồng; nhu cầu nước/ánh sáng/phân bón; cảnh báo vùng (mock: vụ Đông ở Đông Anh dễ mốc sương).
- **Chẩn đoán vận nuôi/cá** dùng chung luồng nhưng bắt buộc bộ câu hỏi triệu chứng có cấu trúc và có thể kích hoạt cảnh báo đỏ (mục 7.5, 7.6).

### 7.3 Đọc nhãn vật tư & kiểm tra trước hành động (M4)

#### 7.3.1 Đọc nhãn & tra cứu vật tư

- **Camera chụp nhãn** có khung hướng dẫn 3 vùng chữ (hoạt chất, liều dùng, cách ly); nhận diện nhanh "đã thấy 3 vùng chữ · giữ yên máy"; hỗ trợ thư viện ảnh.
- **Kết quả đọc nhãn** gồm: tên thương mại, loại (thuốc trừ sâu/bệnh/cỏ, phân bón, thuốc thú y, vắc-xin, thức ăn, hóa chất xử lý nước), nhóm độc, độ tin cậy đọc (`AI đọc rõ 98%` — nút Sửa thông tin), hoạt chất + hàm lượng (mock: Abamectin 3.6% = 36 g/lít; Toltrazuril 25 mg/ml), đối tượng phòng trừ, liều theo bình 16 lít/gốc/m²/lít nước uống, thời gian cách ly hoặc ngưng thuốc theo loại sản phẩm (mock ToltraVet: thịt gà 14 ngày, thịt lợn 77 ngày, trứng "Không dùng cho gà đang đẻ"), cây/loài phù hợp và không phù hợp, cảnh báo độc với ong/cá, bảo hộ tối thiểu (khẩu trang, găng tay, kính, áo dài tay).
- **Giải thích dễ hiểu:** chuyển số liệu thành câu bình dân: "Pha 1 nắp chai (10 ml) cho 1 bình 16 lít, phun sáng sớm hoặc chiều mát. Sau khi phun phải chờ đủ 7 ngày mới hái rau cho cả nhà ăn." Nếu không đọc rõ hoặc không có CSDL → nút nhập/sửa tay, kết quả kiểm tra tối đa B, không cho kết luận "An toàn".
- **Tra cứu vật tư (4.2):** tìm theo tên/hoạt chất/đối tượng/cây-con; chip nhóm (thuốc BVTV, sinh học, thú y, thức ăn, phân bón); hiển thị nhóm độc, thời gian cách ly/ngưng thuốc, "Không cần ngưng thuốc" cho chế phẩm sinh học/thức ăn nếu dữ liệu xác nhận.
- **Kho vật tư (4.3, R2/R3):** số lượng còn/tổng, hạn dùng + số ngày còn, cảnh báo sắp hết hạn (mock: còn 13 ngày/21 ngày), sắp hết hàng, "đủ dùng khoảng 1 ngày" cho thức ăn; quét nhãn để thêm; lưu ý thuốc quá hạn kém hiệu quả, không nên dùng.

#### 7.3.2 Luồng kiểm tra trước hành động (bước 4.4–4.8)

Áp dụng cho: **Tưới nước · Bón phân · Phun thuốc · Dùng thuốc thú y · Tiêm vắc-xin · Tẩy giun/sát trùng · Nhập đàn · Xuất bán · Thả giống · Cho ăn · Xử lý nước ao · Thay nước · Thu hoạch**.

```mermaid
sequenceDiagram
    actor U as Người dùng
    participant APP as App
    participant RE as Rule Engine
    participant AI as AI/LLM
    participant W as Thời tiết & KB vùng

    U->>APP: Chọn hành động (bước 1/4)
    U->>APP: Chọn đối tượng (cây/đàn/ao) + vật tư (kho/chụp nhãn/tìm) + liều + thời điểm (bước 2/4)
    APP->>W: Dự báo 24–48h tại vị trí trang trại + ngưỡng theo loài/cây
    APP->>RE: Cây/con/ao, giai đoạn, vật tư, liều, lịch sử nhật ký, ngày thu hoạch/xuất bán dự kiến, người cần chú ý, thời tiết
    RE-->>APP: Mức kết luận A/B/C + danh sách mã lý do + đề xuất khung giờ/liều/phương án thay thế
    APP->>AI: Kết luận + lý do + ngữ cảnh
    AI-->>APP: Diễn giải dễ hiểu + mẹo thực hiện (không đổi mức)
    APP-->>U: Màn 4.7 A Phù hợp / B Cần cân nhắc / C Không nên (bước 4/4)
    U->>APP: Xác nhận đã thực hiện
    APP->>APP: Ghi nhật ký tự động + mở/ kéo dài Cửa sổ an toàn nếu là thuốc/hóa chất
    APP-->>U: Màn 4.8 "Đã ghi nhật ký" + đếm ngược ngày an toàn
```

- **Nguyên tắc quyết định:** kết luận A/B/C do **Rule Engine** quyết định trên dữ liệu có cấu trúc; AI chỉ diễn giải và bổ sung mẹo, **không được nâng mức kết luận**. Đây là quyết định ảnh hưởng sức khỏe nên phải nhất quán, giải thích được, kiểm toán được. Tuyệt đối **không tính điểm trung bình** rồi suy ra an toàn; mức cao nhất thắng: `C` nếu có bất kỳ điều kiện cứng, ngược lại `B` nếu có điều kiện mềm/thiếu dữ liệu, ngược lại `A`.
- **Đầu vào bắt buộc:** đối tượng + giai đoạn + mục đích; hành động; vật tư + nhãn/CSDL (nếu cần); liều dự định + đơn vị; thời điểm dự định; lịch sử nhật ký liên quan (cùng hoạt chất, lần phun/bón/dùng thuốc gần nhất, ngày thu hoạch/xuất bán dự kiến); thời tiết dự báo; người cần chú ý; thể tích/số con/trọng lượng nếu cần tính liều.
- **Màn 4.5 (cây/đàn/ao & vật tư):** chọn đối tượng, vật tư (từ kho / chụp nhãn / tìm), liều dự kiến; hiển thị cảnh báo liều ngay khi nhập: đúng khuyến cáo (xanh), cao hơn khuyến cáo (đỏ, nguy cơ tồn dư), thấp hơn khuyến cáo (vàng, có thể không hiệu quả); chọn thời điểm "Bây giờ / Chọn giờ / Sáng mai / Chiều nay / Giờ khác".
- **Kết quả 4.7:** mỗi màn gồm nhãn mức A/B/C, kết luận 1 câu, thẻ đối tượng + vật tư + liều, danh sách "AI đã kiểm tra" có mã lý do + hướng khắc phục, phần "Sau khi phun/bón/dùng" hiển thị thời gian cách ly/ngưng thuốc và ngày an toàn sớm nhất; CTA chính xác nhận & ghi nhật ký; CTA phụ đổi thời điểm/đặt nhắc/phương án thay thế; footer miễn trừ tham khảo.
- **Khi C:** vẫn hiển thị phương án thay thế ưu tiên không hóa chất (mock 4.7C: 1) Bt-Green WP sinh học, không cần cách ly; 2) thuốc cách ly ngắn hơn (neem/Azadirachtin); 3) hái trước rồi xử lý lứa sau). Người dùng vẫn có thể ghi nhật ký "thực hiện dù có cảnh báo" (BR-DC-04); hệ thống ghi cờ cảnh báo và áp dụng đầy đủ thời gian cách ly/ngưng thuốc.
- **Lưu vết:** mỗi lần kiểm tra lưu `DECISION_CHECK` gồm input snapshot, kết quả A/B/C, danh sách mã lý do, đề xuất, phiên bản rule pack, phiên bản KB, thời điểm; phục vụ truy vết/khiếu nại.
- **Nếu thiếu thông tin quan trọng** (không rõ liều, không rõ giai đoạn, không đọc được nhãn, không có trong CSDL): tối đa B; yêu cầu bổ sung; không tự bịa số liệu.

**Khung điều kiện A/B/C theo lĩnh vực (chi tiết & ví dụ ở mục 8; tham số `[cần chuyên gia chốt]`):**

| Mức                  | Trồng trọt                                                                                                                                                                                                                                                                                                                                                                       | Chăn nuôi                                                                                                                                                                                                                                                                                                                       | Thủy sản / VAC                                                                                                                                                                                                                                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **C — Không nên**    | Hoạt chất cấm/không có trong danh mục; không đăng ký cho cây/nhóm cây đó; ngày thu hoạch dự kiến `< ngày phun + thời gian cách ly`; liều vượt tối đa trên nhãn; lặp cùng hoạt chất trong khoảng tối thiểu ghi trên nhãn                                                                                                                                                          | Thuốc cấm/ngoài danh mục; ngày xuất bán/giết mổ dự kiến `< ngày dùng + thời gian ngưng thuốc (thịt)`; thuốc chống chỉ định cho vật nuôi đang đẻ/cho sữa mà đàn đang đẻ/cho sữa; đàn đang cảnh báo dịch nguy hiểm → không xuất bán/giết mổ; liều vượt tối đa; cộng kiểm tra trước tiêm: vắc-xin hết hạn/không bảo quản lạnh đúng | Thuốc/kháng sinh/hóa chất cấm; thu hoạch trước ngày hết ngưng thuốc; chỉ số nước ở mức nguy hiểm → không thả giống, không dùng hóa chất làm giảm oxy; thả giống chưa thuần nước/chênh lệch nhiệt độ-pH vượt ngưỡng; aquaponics dùng thuốc/hóa chất không phù hợp cả cá và rau; phun thuốc độc cá trong nhà màng/ao liền kề khi hệ aquaponics |
| **B — Cần cân nhắc** | Cây không có trong danh sách đăng ký trên nhãn (nhưng cùng nhóm cây); nắng gắt/nhiệt độ cao/gió mạnh tại giờ dự định → gợi ý khung khác; dự báo mưa trong 24–48h → gợi ý dời (nếu có khung an toàn); cây đang ra hoa (ong, thụ phấn); bón đạm sát ngày thu hoạch rau ăn lá; đất/chậu còn ẩm, sắp mưa (tưới); thiếu thông tin (không rõ liều/giai đoạn); liều thấp hơn khuyến cáo | Dùng kháng sinh khi chưa có chẩn đoán/ý kiến thú y; lặp cùng nhóm kháng sinh thời gian ngắn; tiêm vắc-xin khi đàn đang có dấu hiệu bệnh; vắc-xin không rõ hạn/bảo quản lạnh; nắng nóng → tiêm, vận chuyển, nhập đàn vào giờ mát; nhập đàn mới không qua nuôi cách ly riêng; số con dùng tính liều khác số con hiện có           | Sắp mưa lớn → hoãn bón vôi/xử lý nước/điều chỉnh liều; trưa nắng gắt → thả giống/xử lý vào sáng sớm/chiều mát; dùng men vi sinh quá sớm sau hóa chất diệt khuẩn; mật độ thả vượt khuyến cáo; thể tích ao chưa khai báo/không chắc → liều có thể sai; nước ao thấp/rét → giảm ăn; thiếu dữ liệu nước/vol                                      |
| **A — Phù hợp**      | Không kích hoạt điều kiện nào; vẫn hiển thị liều khuyến cáo, bảo hộ, thời gian cách ly sẽ phát sinh                                                                                                                                                                                                                                                                              | Không kích hoạt điều kiện nào; hiển thị liều đã tính, cách dùng, thời gian ngưng thuốc cho thịt/trứng/sữa                                                                                                                                                                                                                       | Không kích hoạt điều kiện nào; hiển thị liều theo thể tích, thời điểm dùng, thời gian ngưng thuốc                                                                                                                                                                                                                                            |

> Với hành động **Tưới**, không cần vật tư; chỉ đánh giá thời tiết, loại vườn, lần tưới gần nhất. Với **xuất bán/giết mổ**, luôn kiểm tra thêm cảnh báo dịch và tình trạng bệnh của đàn (BR-LV-08, BR-LV-12). Với **hóa chất xử lý ao**, liều tính theo thể tích hoặc diện tích bề mặt tùy loại (mục 10.2).

### 7.4 Lịch chăm sóc, quy trình mẫu, nhật ký, báo cáo & rủi ro (M5)

- **Quy trình mẫu (template):** theo loại cây × vùng khí hậu, hoặc loài × mục đích × vùng; các mốc tính theo "ngày sau trồng/ngày nuôi/ngày thả". Ví dụ mock: Rau ăn lá 25–40 ngày · 4 giai đoạn · 14 việc; Cà chua 90–110 ngày · 5 giai đoạn · 32 việc; Dưa leo 60–70 ngày · 24 việc; Dâu tây 120–150 ngày; Nuôi gà ta thả vườn 4–5 tháng · 26 việc; Nuôi lợn thịt nông hộ (chờ chốt); Nuôi cá rô phi/trắm ao 6–8 tháng · 18 việc. Mỗi template ghi rõ nguồn, vùng áp dụng, người duyệt, trạng thái; người dùng chỉnh được ngày và bỏ qua việc không áp dụng.
- **Sinh lịch:** khi tạo đơn vị sản xuất → áp template → sinh lịch nhắc việc (tưới, bón thúc, tỉa, phòng sâu, tiêm phòng, sát trùng, xuất bán dự kiến…). Mock hoàn tất onboarding tạo "lịch chăm sóc 30 ngày đầu" gồm các việc mẫu.
- **Thời tiết & lịch:** thời tiết bất lợi → **đề xuất** dời lịch kèm lý do (mock: "Chiều mai 16/12 có mưa lớn 80%, đất sẽ đủ ẩm → AI dời lịch tưới cải ngọt sang 17/12"; "Giữ lịch cũ" hoặc chấp nhận dời) — **không tự động dời** khi người dùng chưa xác nhận (BR-CAL-03). Nhắc việc bón/phun/dùng thuốc mở thẳng luồng kiểm tra trước hành động, không ghi thẳng nhật ký (BR-CAL-02).
- **Nhắc việc tự do:** loại việc, cây/con/ao, lặp lại hằng ngày/theo giai đoạn/tùy chỉnh, giờ nhắc (sáng sớm/chiều mát), tự bỏ qua khi trời mưa (nếu bật), nhắc cả nhà/thành viên; gom nhắc cùng ngày thành 1 thông báo buổi sáng (cấu hình giờ); tối đa 2–3 việc/ngày theo quy trình.
- **Nhật ký sản xuất:** các loại sự kiện: tưới, bón phân, phun thuốc, thu hoạch, cho ăn, thuốc thú y, tiêm phòng, ghi chú, chết/loại, nhập thêm, bán, giết mổ, cân mẫu, đo nước, thay nước, té vôi/xử lý, thu trứng/sữa, phát hiện bệnh. Nguồn tạo: tự sinh từ kiểm tra/đã làm (1 chạm), thêm thủ công (form có gợi ý liều như 5.3: 20 g/gốc × 24 gốc = 480 g, khuyến cáo 20–30 g/gốc), giọng nói được AI tách trường và người dùng bấm **Đúng** để xác nhận. Ghi được cờ _"thực hiện dù có cảnh báo"_, người tạo, ảnh, chi phí nếu có, hoạt động offline.
- **Sửa/xóa nhật ký:** không xóa cứng; tạo bản ghi điều chỉnh có lịch sử; mọi thay đổi liên quan thuốc/hóa chất phải tính lại cửa sổ an toàn và lưu lý do (BR-PHI-05). Sửa số con không làm thay đổi trực tiếp tồn đàn mà tạo sự kiện điều chỉnh có ngày (BR-LV-02).
- **Báo cáo sức khỏe & rủi ro:** R1 tóm tắt tuần vài dòng có nghe đọc; R2 màn 5.5 báo cáo tháng gồm điểm sức khỏe 0–100 (mock 82/100 — Tốt, +6 so với tháng trước), 6 thành phần (phòng sâu bệnh 90, tưới tiêu 85, dinh dưỡng 78, an toàn hóa chất 76, sức khỏe vật nuôi 80, môi trường ao 72), biểu đồ tuần, số lần bón/phun theo tháng, top rủi ro, 3 đề xuất tuần. Màn 5.6 đánh giá rủi ro phân nhóm Thời tiết / Sâu bệnh / Vật nuôi / Ao cá / Hóa chất–tồn dư / Dinh dưỡng đất, mức Cao/Trung bình/Thấp, đối tượng ảnh hưởng, việc nên làm. Công thức điểm & rủi ro ở mục 10.7. Luôn ghi nguồn "đánh giá do AI tổng hợp từ nhật ký, thời tiết, dữ liệu khuyến cáo, mang tính tham khảo".
- **Chia sẻ báo cáo:** lưu ảnh, xuất PDF, Zalo, sao chép link (R2; lưu ý quyền riêng tư).

### 7.5 Chăn nuôi (M8)

**Hồ sơ & sổ đàn:**

- Quản lý theo **đàn/lứa** cho gia cầm, lợn thịt (đàn gà mock: 42 con = 30 thịt + 12 mái đẻ, 105 ngày tuổi, 1,6 kg gà thịt TB, 8 trứng/ngày, thức ăn 3,2 kg/ngày cả đàn, còn kho 25 kg đủ 7 ngày). Cá thể (tên/tai số) là tùy chọn cho bò, dê, lợn nái (chưa mở UI ngoài phạm vi).
- Biến động số con theo **sự kiện có ngày**: nhập ban đầu + nhập thêm − chết − loại − bán − giết mổ; không sửa trực tiếp tổng số con. Mọi sự kiện lưu người ghi, ngày giờ, ghi chú, ảnh.
- Ngày tuổi tự tăng mỗi ngày từ ngày nở/nhập trừ ngày tuổi đã khai báo; hiển thị tuần tuổi/ngày nuôi.
- **Cân mẫu định kỳ** (mock: gà cân 5 con/tuần, 0,7 kg ở T10 → 1,6 kg ở T15, mục tiêu Tết 1,8–2 kg; lợn 32 kg T1 → 68 kg T9, trung bình tăng 650 g/ngày; 2 con cân mẫu 67/69 kg) → cập nhật trọng lượng TB, sinh khối, FCR; nếu chưa cân → ước theo đường tăng trưởng chuẩn của giống và ghi rõ "ước tính".
- **Thức ăn:** loại cám + lượng/ngày (mock gà 3,2 kg cả đàn; lợn 9 kg cả chuồng · 3 bữa; cá 3 kg rô phi giảm còn 1,5 kg ngày rét); theo dõi tồn kho, số ngày đủ dùng; gợi ý theo tuần tuổi và thời tiết.

**Lịch tiêm phòng & chăm sóc:**

- Khi tạo đàn → áp template theo **loài × mục đích × vùng**: tiêm/nhỏ vắc-xin, tẩy giun, bổ sung vitamin/điện giải, chuyển thức ăn theo giai đoạn, vệ sinh sát trùng chuồng, dự kiến xuất bán/bắt đầu đẻ. Mock gà: Newcastle Lasota mũi 2 (nhỏ mắt/mũi), Gumboro (uống), Cúm gia cầm H5 (tiêm dưới da cổ); nhắc Newcastle Lasota 12 gà mái đẻ ngày 18/12, mũi tiếp theo ~18/06/2027 (khoảng 6 tháng); lợn: Dịch tả lợn cổ điển 02/11, LMLM mũi 2 20/11, tẩy giun Ivermectin 20/11 (ngưng thuốc 28 ngày), phun sát trùng chuồng định kỳ 2 tuần.
- Vắc-xin đã tiêm trước khi nhập đàn (khai báo lúc nhập) → đánh dấu hoàn thành các mốc tương ứng.
- Nhắc tiêm phòng mở **Kiểm tra trước khi tiêm** (đàn có đang bệnh, vắc-xin còn hạn, bảo quản lạnh 2–8°C, thời tiết).
- Template do chuyên gia thú y duyệt, ghi rõ _"tham khảo, theo hướng dẫn thú y địa phương"_; người dùng chỉnh được ngày; nguồn gợi ý Cục Chăn nuôi và Thú y; mua vắc-xin tại cửa hàng có giấy phép.

**Chẩn đoán bệnh & cảnh báo đỏ:**

- Người dùng chọn đàn + chụp ảnh/video con vật, phân (hoặc mô tả) + trả lời **bộ câu hỏi triệu chứng có cấu trúc**: số con bệnh, số chết 24h, ăn uống, hô hấp, phân, mào/da, ngày tuổi, vắc-xin đã tiêm.
- **Rule Engine kiểm tra dấu hiệu dịch nguy hiểm trước:** tỷ lệ chết đột biến trong 24h vượt ngưỡng theo loài (BR-LV-04, BR-LV-16) hoặc triệu chứng khớp danh sách bệnh nguy hiểm → **CẢNH BÁO ĐỎ**: cách ly con bệnh; không bán/giết mổ/ăn; xử lý xác đúng cách (chôn với vôi bột, xa nguồn nước); liên hệ thú y xã/tỉnh; bảo hộ khi tiếp xúc; ghi sự kiện dịch bệnh vào nhật ký đàn. **Không đưa phác đồ điều trị** trong trường hợp này.
- Nếu không có dấu hiệu nguy hiểm → AI trả các khả năng bệnh + độ tin cậy (mock 8.1 cầu trùng gà 86%, Eimeria spp., 3/30 gà thịt có dấu hiệu, phân sáp nâu đỏ lẫn máu, nền chuồng ẩm) + biện pháp ưu tiên cách ly, vệ sinh, điện giải, chăm sóc; khi cần dùng thuốc → khuyến nghị hỏi thú y + đọc nhãn thuốc đang có → kiểm tra trước khi dùng thuốc → ghi sổ đàn → mở thời gian ngưng thuốc.
- Mock 8.1 xử lý cầu trùng: tách 3 con có dấu hiệu, thay trấu ướt, rắc vôi bột quanh chuồng; thuốc trị cầu trùng Toltrazuril pha nước uống 2 ngày; **không cho 12 mái đẻ uống chung máng thuốc**; gọi thú y xã Uy Nỗ khi có gà chết hoặc bệnh lan sang đàn khác.
- **Kháng sinh:** AI không gợi ý kháng sinh để phòng bệnh hay kích thích tăng trưởng (BR-LV-05). Khi người dùng hỏi thuốc điều trị: ưu tiên biện pháp chăm sóc + khuyến nghị hỏi thú y; mức độ được nêu tên thuốc cụ thể theo nhãn đang là câu hỏi mở pháp lý cần chốt.
- **Ngưng thuốc & sản phẩm:** áp dụng `SAFETY_WINDOW` cho thịt/trứng/sữa theo loài và loại sản phẩm; không có giá trị riêng cho trứng/sữa mà nhãn không cho phép dùng trên vật nuôi đang đẻ/cho sữa → không kết luận an toàn cho trứng/sữa. Khi ghi nhận thu trứng/sữa hằng ngày trong thời gian ngưng thuốc → tự gắn cờ **"Không nên dùng"**, gợi ý loại bỏ, không đưa vào thực đơn. Vật nuôi chết hoặc bệnh: không bao giờ kết luận an toàn để ăn/bán.
- **Mock 8.2/8.3 ToltraVet 2.5% (Toltrazuril 25 mg/ml, chai 100 ml):** liều gà 1 ml/1 lít nước uống, 2 ngày liên tục, pha dùng hết trong 24h; ngưng thuốc thịt gà 14 ngày, thịt lợn 77 ngày, trứng "không dùng cho gà đang đẻ"; 30 gà thịt uống ~6 lít nước/ngày → 6 ml/ngày × 2 ngày; tách 12 mái đẻ. Ngày an toàn tính theo mục 10.3: liều cuối 16/12 17:00 + 14 ngày = **30/12 17:00**; mock 8.2/8.3 đang ghi 31/12/“còn 16 ngày” `[Mock lệch chuẩn]` — xem 12.4.
- **Dịch bệnh theo khu vực (R3 nếu có nguồn):** nhận cảnh báo theo tỉnh/xã → thông báo cho hộ có loài liên quan; nội dung dịch gì, khu vực, việc cần làm ngay (an toàn sinh học, hạn chế ra vào, sát trùng, không mua con giống không rõ nguồn), nhắc tiêm phòng nếu có vắc-xin; nghi dịch nguy hiểm → hướng dẫn báo thú y địa phương; bệnh lây sang người (cúm gia cầm, liên cầu khuẩn ở lợn) → cảnh báo sức khỏe gia đình.

### 7.6 Thủy sản (M9)

- **Hồ sơ ao/bể:** loại (ao đất/bể bạt/bể xi măng/bồn/aquaponics — aquaponics R3), diện tích, độ sâu nước TB → tự tính **thể tích**; có sục khí; nguồn nước; lứa thả: loài, ngày thả, số lượng/khối lượng giống, cỡ giống; mục tiêu cỡ thu hoạch. Mock 8.4: Ao cá sau nhà 300 m², sâu 1,4 m; 600 cá rô phi (350 g/con TB) + 40 cá trắm cỏ (1,2 kg/con); cá rô phi lớn dần 80 g T8 → 350 g T12, bắt bán khi 450–500 g; nhiệt độ nước 17°C sáng nay; có vài con mảng trắng như bông.
- **Vòng việc hằng ngày & cảnh báo môi trường nước:**
  1. **Tối hôm trước:** dự báo thời tiết theo giờ → nếu có nguy cơ thiếu oxy (oi bức, áp thấp, giông, âm u nhiều ngày, nước lạnh) → thông báo **buổi tối hôm trước** (BR-AQ-09): bật sục khí ban đêm, giảm/ngừng cho ăn, kiểm tra cá nổi đầu lúc rạng sáng.
  2. **Sáng:** nhắc quan sát hành vi cá (nổi đầu, bơi lờ đờ) + có thể đo/nhập chỉ số nước (pH, nhiệt độ, oxy, NH3, NO2, độ kiềm, độ trong) hoặc chụp que/bộ test màu (AI đọc màu, người dùng xác nhận — R3). **Không bắt buộc đo**; thiếu chỉ số thì dựa vào thời tiết + hành vi + kinh nghiệm quan sát.
  3. So ngưỡng an toàn/cảnh báo/nguy hiểm theo loài (chuyên gia chốt) → trong ngưỡng: gợi ý lượng thức ăn hôm nay; ngoài ngưỡng: cảnh báo + việc nên làm theo thứ tự ưu tiên (sục khí, thay nước, giảm ăn trước; hóa chất sau) → kiểm tra trước khi xử lý nước (liều theo thể tích hoặc diện tích bề mặt tùy loại).
  4. Ghi nhật ký thức ăn, cá chết, hành vi, hành động; cân mẫu định kỳ (mock kéo lưới mẫu mỗi tháng) → cập nhật trọng lượng TB, sinh khối, FCR.
- **Gợi ý cho ăn:** `lượng ăn/ngày = sinh khối ước tính × % theo cỡ cá và nhiệt độ nước`; **giảm hoặc ngừng** khi nước xấu, thời tiết xấu, cá bệnh. Mock: ao 600 rô phi 350 g + 40 trắm 1,2 kg ≈ 258 kg sinh khối; ngày thường 3 kg cám viên nổi 28% đạm ≈ 1,16% sinh khối; ngày rét 17°C giảm còn 1,5 kg (~0,58%), cho ăn lúc trưa khi nước ấm nhất.
- **Chẩn đoán bệnh cá:** ảnh cá (thân, mang, vây) + hành vi + chỉ số nước/quan sát; mock 8.1 nấm thủy mi (Saprolegnia spp., tin cậy 81%, nước dưới 20°C, mảng sợi trắng xám như bông, vết xây xát): mức nhẹ → xử lý môi trường là chính (nâng mực nước lên 1,5 m, vớt cá yếu, hạn chế kéo lưới làm xây xát; vôi bột 2 kg/100 m² ao, té đều buổi sáng, nhắc lại sau 7 ngày = 6 kg cho 300 m²; cá ít có thể tắm nước muối 2–3% trong 5 phút; giảm còn một nửa cám, cho ăn lúc trưa). Nếu cá chết hàng loạt → **ưu tiên kiểm tra môi trường nước trước**, sau đó mới xét bệnh; nghi bệnh → liên hệ cán bộ thủy sản/thú y (BR-AQ-08).
- **Ngưng thuốc & thu hoạch:** ngưng thuốc áp dụng cho **cả lứa trong ao/bể** (không cách ly từng con, BR-AQ-07); kiểm tra trước thu hoạch cá; nếu ao dùng nước tưới vườn hoặc aquaponics → cập nhật cửa sổ an toàn cho rau liên quan (mặc định thận trọng, chuyên gia chốt; BR-AQ-10, BR-X-05).
- **Cảnh báo theo vùng/mùa:** tháng 12–1 không thả cá giống khi nước dưới 20°C; rét đậm có thể gây nấm thủy mi; nước ao dưới 18°C → nâng mực nước, giảm ăn, té vôi.

### 7.7 Quy tắc liên lĩnh vực VAC (`BR-X-*`)

Chỉ áp dụng khi hộ có ≥ 2 lĩnh vực; đây là giá trị khác biệt của NomoGreen. Chi tiết mã quy tắc ở 8.3; tóm tắt tình huống:

| Tình huống                                                        | Quy tắc / hành vi                                                                                                                                           |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phun thuốc BVTV ghi **"độc với cá"** khi vườn có ao/bể gần đó     | Kiểm tra trước khi phun nâng tối thiểu **B**: nhắc không phun khi gió hướng về ao, không rửa bình/đổ thuốc thừa xuống ao. Phun trong hệ aquaponics → **C**. |
| Phun thuốc **"độc với ong"** khi hộ nuôi ong hoặc cây đang ra hoa | Nâng tối thiểu **B**; gợi ý phun chiều tối, che/đóng tổ.                                                                                                    |
| Gia cầm **thả vườn**                                              | Khu vực/cây đang trong thời gian cách ly → nhắc **không thả** gia cầm vào; rau, cỏ, quả đang cách ly **không dùng làm thức ăn** cho vật nuôi/cá.            |
| Bón **phân chuồng** cho rau                                       | Phân chưa ủ hoai → cảnh báo nguy cơ vi sinh, **C** với rau ăn sống/ăn lá sắp thu hoạch. Phân từ đàn đang dùng thuốc → ghi chú vào nhật ký vườn.             |
| Dùng **nước ao** tưới rau                                         | Ao vừa xử lý hóa chất/thuốc → cảnh báo, gợi ý chờ hết thời gian ngưng.                                                                                      |
| Đàn nghi bệnh lây sang người                                      | Cảnh báo sức khỏe cả nhà; trẻ nhỏ, người già hạn chế tiếp xúc chuồng.                                                                                       |
| Trung tâm an toàn thực phẩm                                       | Gộp hiển thị: cây đang cách ly · đàn đang ngưng thuốc (thịt/trứng/sữa) · ao đang ngưng thuốc · ngày an toàn gần nhất của từng loại.                         |

### 7.8 Trung tâm an toàn thực phẩm & kiểm tra trước thu hoạch/xuất bán

**Trung tâm an toàn thực phẩm (6.1, R1):**

- Tóm tắt số lượng: `an toàn / chờ đủ ngày / cần chú ý` (mock: 5 an toàn · 4 chờ đủ ngày · 1 cần chú ý).
- Nhóm "Đang trong thời gian cách ly": với từng luống/vườn hiển thị số ngày còn lại, tên cây, hoạt chất, ngày phun, ngày thu hoạch được (mock: Dưa leo giàn 2 — Emaben 2.0EC cách ly 6 ngày, phun 12/12 17:30, thu được từ 18/12; Bắp cải luống 6 — AbaGreen 3.6EC cách ly 7 ngày, phun sáng 15/12, thu từ 22/12).
- Nhóm "Đang ngưng thuốc thú y": theo đàn/lứa và loại sản phẩm (mock: Gà thịt 30 con — ToltraVet 2.5% ngưng 14 ngày, liều cuối 16/12, bán/giết thịt từ 31/12 [sửa 30/12 theo 12.4]; Lợn thịt 4 con — Ivermectin tẩy giun 20/11, ngưng 28 ngày, còn 3 ngày, bán từ 18/12). Nhóm "Cần chú ý": Rau muống luống 4 — đã hết cách ly nhưng phun 2 loại thuốc liền nhau, nhà có trẻ nhỏ nên đợi thêm 2 ngày (người lớn dùng được từ hôm nay 15/12, bé từ 17/12). Nhóm "An toàn để dùng, bán": cải ngọt, cà chua, xà lách, trứng gà, cá rô phi/trắm.
- Lịch sử 30 ngày qua: số lần phân hữu cơ, phân hóa học, thuốc sinh học, thuốc hóa học, thuốc thú y; ghi chú các lần dùng thuốc đã được kiểm tra trước đúng liều; xem nhật ký chi tiết.
- Mỗi mục "chờ đủ ngày" mở màn chi tiết cách ly/ngưng thuốc (6.2, 8.3): vòng đếm ngược = số ngày đã qua / thời gian cách ly (đỏ khi còn hơn nửa thời gian, vàng khi gần hết, xanh khi an toàn), thông tin thuốc, hoạt chất, liều đã dùng, ngày giờ dùng cuối, ngày an toàn sớm nhất, nút nhắc khi hết cách ly, giải thích "Thời gian cách ly/ngưng thuốc là gì?" (kể cả cảnh báo rửa/nấu chín không loại bỏ hết tồn dư; nhà có trẻ nhỏ/người già/bà bầu nên đợi thêm 1–2 ngày).

**Kiểm tra trước thu hoạch / xuất bán (6.3):**

- Người dùng chọn đối tượng muốn thu/bán (mock danh sách: Cải ngọt · Luống 2 → An toàn; Rau muống · Luống 4 → Cần chú ý; Dưa leo · Giàn 2 → Đang cách ly; Cà chua · Luống 1 → Chưa tới vụ; Gà thịt · 30 con → Ngưng thuốc đến 31/12 [sửa 30/12]; Lợn thịt · 4 con → còn 3 ngày ngưng thuốc; Trứng gà · 12 mái đẻ → An toàn).
- Hệ thống kiểm tra: các lần phun thuốc 30 ngày và thời gian cách ly; loại phân bón gần đây; thuốc thú y đã dùng và thời gian ngưng thuốc; người ăn trong nhà (trẻ nhỏ/người cao tuổi/bà bầu); bệnh/dịch của đàn; tình trạng nước ao gần thu cá.
- **Ba kết quả:**
  - **An toàn:** đã qua toàn bộ cửa sổ an toàn; không có hoạt chất cấm trong lịch sử vụ; nhật ký đủ tin cậy; không có cờ cảnh báo còn hiệu lực. Mock 6.3 An toàn (Cải ngọt luống 2, phun lần cuối 30/11 — 15 ngày trước, thuốc cách ly 7 ngày đã qua đủ; chỉ bón phân hữu cơ vi sinh 2 tuần qua; an toàn cho trẻ nhỏ/người cao tuổi) và màn 1 Bắp cải an toàn sau 22/12.
  - **Cần chú ý:** qua cách ly nhưng sát mốc/ghi ngày không giờ; nhật ký có khoảng trống hoặc không rõ vật tư; dùng vật tư không rõ nguồn; nhiều hoạt chất liền nhau/nhà có nhóm nhạy cảm (mock Rau muống: tách ngày người lớn hôm nay, trẻ nhỏ từ 17/12; nút "Hái cho người lớn & ghi nhận" / "Nhắc tôi ngày 17/12"); bón đạm gần ngày thu hoạch rau ăn lá; đàn vừa khỏi bệnh gần đây; nước ao xấu gần ngày thu cá. Kèm hướng dẫn sơ chế/rửa/ngâm/gọt vỏ nếu phù hợp.
  - **Chưa nên:** còn trong thời gian cách ly/ngưng thuốc (hiển thị ngày an toàn); có hoạt chất cấm trong vụ; đàn đang bệnh/nghi dịch; con vật chết; trứng/sữa trong thời gian ngưng thuốc bị chống chỉ định. Mock 6.3 Chưa nên (Dưa leo giàn 2 còn 3 ngày cách ly: phun Emaben 2.0EC 12/12 17:30, nhãn cách ly 6 ngày, an toàn từ 18/12 17:30; giải thích rửa/gọt không loại bỏ hết thuốc đã ngấm; khuyên không hái bớt quả để bỏ).
- **Luôn kèm:** miễn trừ "Đánh giá sơ bộ dựa trên thông tin bạn đã ghi, không thay thế xét nghiệm dư lượng"; hiển thị **mức độ đầy đủ dữ liệu** (ví dụ "Nhật ký vụ này đầy đủ 80%") để người dùng hiểu độ tin cậy; nhắc rửa/ngâm nước muối loãng 5 phút, tráng lại nước sạch như hướng dẫn thực hành (không thay thế việc chờ đủ ngày).
- **Người dùng "Dùng ngay" (không nhật ký)** hỏi "thu hoạch được chưa": AI hỏi lần phun gần nhất (thuốc gì, ngày nào), tính tạm, mời ghi nhật ký; không kết luận An toàn nếu thiếu thông tin thời gian cách ly.
- **Sau kết quả An toàn → Ghi nhận thu hoạch (6.4):** sản lượng (kg/bó), ngày giờ, ảnh, chất lượng (Kém/Tạm/Khá/Tốt/Rất tốt), mục đích (Gia đình dùng/Bán/Biếu) → cập nhật năng suất/chi phí, gợi ý thực đơn/thực đơn từ vườn (R2/R3), và mời tạo hồ sơ nguồn gốc (R3). Với đàn/cá, ghi nhận loại thu một lần (thịt, cá) hoặc thu liên tục (trứng, sữa).

### 7.9 Hồ sơ nguồn gốc & QR (R3)

- Hồ sơ tổng hợp tự động theo **lô thu hoạch**: cây/giống/đàn/ao, ngày trồng/thả, vật tư đã dùng (tên, hoạt chất, ngày, liều), ngày hết cách ly/ngưng thuốc (và lần dùng cuối), ngày thu hoạch, ảnh, sản lượng, người trồng/trang trại ở mức công khai. Mock 6.5: mã lô `CN-L2-151226`, "Hành trình của luống rau" gieo 10/11 → bón 18/11 → phun 30/11 (cách ly 7 ngày, hết 07/12) → bón hữu cơ 05/12 → thu 15/12 (sau lần phun cuối 15 ngày), kèm câu ghi chú.
- Người dùng chọn trường công khai; mặc định **ẩn** vị trí chính xác và thông tin cá nhân.
- Trang công khai khi quét QR ghi rõ: _"Thông tin do người trồng tự khai báo"_, "chưa phải chứng nhận của cơ quan kiểm định"; không dùng biểu tượng/ngôn từ giống chứng nhận.
- Hồ sơ đã chia sẻ là **ảnh chụp (snapshot)** tại thời điểm tạo; sửa nhật ký sau đó tạo phiên bản mới, có đánh dấu và không âm thầm thay đổi bản đã chia sẻ.
- Chia sẻ qua Zalo, lưu ảnh QR, xem trước "trang người nhận sẽ thấy"; người nhận không cần cài app.

### 7.10 Tiện ích khác

- **Thời tiết & thời vụ (R1):** dự báo theo xã, 24h/7 ngày, biểu đồ mưa %, khung giờ phun tốt/không nên, chỉ số nông nghiệp (lượng mưa, độ ẩm, gió, UV), cảnh báo cây trồng/vật nuôi/ao kèm việc nên làm; thời vụ tháng này trồng gì, lịch chăn nuôi/thủy sản theo tháng, hỏi nhanh về thời vụ (mock "Tết 2027 rơi vào 6/2, còn ~50 ngày, gieo cải ngọt/cải chíp/xà lách 30–40 ngày, hành/rau mùi 40–45 ngày; su hào/bắp cải không kịp").
- **Giá nông sản & vật tư (R2, có điều kiện vùng có dữ liệu):** giá tham khảo theo chợ đầu mối/đại lý (mock cải ngọt 14.000 đ/kg, +8% so với 7 ngày trước; lợn hơi 62.000; gà ta hơi 95.000; trứng gà ta…), chênh lệch theo khu vực, xu hướng 7/30/90 ngày, cảnh báo khi giá vượt/ngưỡng (mock "Sẽ báo khi Long Biên từ 16.000 đ/kg trở lên"); ghi rõ "giá tham khảo tổng hợp, có thể chênh lệch theo nơi bán".
- **Chi phí & năng suất / Sổ thu chi (R2):** mock 7.9: vụ Đông 2026 từ 10/11, chi phí 4,70 triệu; đã thu 3,10 triệu; "Đàn, ao ước tính ~30,9 triệu" (ước tính theo giá hôm nay cho lợn/gà/cá chưa bán, gồm rau, trứng đã bán và phần nhà dùng quy theo giá chợ); cơ cấu chi phí (thức ăn chăn nuôi/cá 68%, phân bón 11%, thuốc BVTV 7%, thuốc thú y/vắc-xin 6%, giống 4%, nước/điện 4%, dụng cụ 1%); sản lượng (cải ngọt 12,5 kg, rau muống 9 kg, trứng gà 236 quả, cà chua/lợn chưa thu); chi gần đây; chụp hóa đơn/thêm chi phí. Ở nông hộ gọi là **Sổ thu chi (tùy chọn)**, ghi bằng giọng nói, bỏ màn FCR/tỷ lệ đẻ đại chúng nhưng dữ liệu vẫn lưu để tính.
- **Sức khỏe & dinh dưỡng / Thực đơn từ vườn (hoãn; kiến thức an toàn giữ ở R1/R2):** màn 7.1–7.5 mock là thiết kế sẵn: thực đơn ưu tiên nông sản vừa thu hoạch và đã qua kiểm tra an toàn, lọc theo nhu cầu bữa ăn (cả nhà/trẻ nhỏ/người cao tuổi/bà bầu/ăn kiêng-tiểu đường), chi tiết món (nguyên liệu, cách nấu, dinh dưỡng ước tính, lưu ý từng người: bé 2 tuổi/người cao tuổi/tiểu đường), dinh dưỡng rau củ, bài viết kiến thức an toàn thực phẩm. Quy tắc: ưu tiên nông sản đã qua kiểm tra an toàn (`BR-NU-01`); nội dung dinh dưỡng là kiến thức chung, không tuyên bố chữa bệnh (`BR-NU-02`); có thể lọc theo nhu cầu (`BR-NU-03`); ghi rõ "giá trị dinh dưỡng ước tính, tham khảo". Kiến thức an toàn khi ăn giữ ngay từ đầu: không ăn con bệnh/chết, rửa rau, chờ hết cách ly, nấu chín kỹ, cảnh báo tồn dư kháng sinh/kháng kháng sinh.
- **Cộng đồng (R3):** đăng câu hỏi kèm ảnh, chia sẻ ca chẩn đoán, bình luận, chuyên mục theo lĩnh vực; chặn bài khuyến khích dùng thuốc cấm; cần kiểm duyệt; lối thoát khi AI chưa chắc (gửi chuyên gia/cộng đồng).
- **Cá nhân & hộ gia đình (R1):** hồ sơ, SĐT, thành viên hộ (mock: Bé Na 2 tuổi, Bà nội 78 tuổi huyết áp cao, cờ có người mang thai), cài đặt thông báo, cỡ chữ lớn, ngôn ngữ Tiếng Việt, đơn vị đo (kg·m²), quyền riêng tư, xuất/xóa dữ liệu, đăng xuất, phiên bản app. Mock có gói Miễn phí/Plus 49.000 đ/tháng, điểm/thành viên Bạc — `[Cần chốt]`, chỉ là giả định prototype.
- **Danh bạ khuyến nông/thú y (mới, R1):** liệt kê theo xã/tỉnh, số điện thoại, giờ làm việc, loại hỗ trợ; nút gọi từ màn cảnh báo đỏ hoặc khi AI không có dữ liệu; chưa có màn riêng trong mock — cần bổ sung.

---

### 7.11 Hội thoại thu thập dữ liệu & nhập liệu tối thiểu (0-text-first) `[Chuẩn hóa mới]`

> **Vấn đề:** nông hộ nói tự nhiên (“hôm nay tôi vừa trồng 1 luống rau cải”, “sáng nay cho 30 gà ăn 3 kg cám”), không biết hoặc không nghĩ đến các thông tin kỹ thuật (loại cải, giống, diện tích, ngày, đơn vị). Nếu bắt điền biểu mẫu, người dùng bỏ dở hoặc ghi thiếu → chuỗi an toàn và nhắc việc không hoạt động. Giải pháp: **AI đóng vai người hỏi ngắn gọn — hiểu ý định, hỏi bổ sung có lựa chọn, xác nhận, rồi lưu hộ**; mục tiêu **0 trường gõ tay bắt buộc**, mỗi lượt 1 câu hỏi, người dùng trả lời bằng giọng nói/chạm chip/ảnh, thời gian tạo dữ liệu cơ bản mục tiêu < 60 giây `[cần chốt]`.

**Phạm vi áp dụng:** mọi thao tác tạo–sửa dữ liệu chính — onboarding (tạo trang trại/khu vực nhanh), thêm luống/cây, thêm đàn (gà R1), thêm ao/lứa (R2), ghi nhật ký thường (trồng, tưới, bón, cho ăn, thu trứng, cá chết…), tạo nhắc việc, ghi thu hoạch/xuất bán, cập nhật hồ sơ hộ (vị trí, nhóm người cần chú ý, mục tiêu), ghi chi phí/kho (R2). Hành động dùng thuốc bảo vệ thực vật/thú y/hóa chất xử lý nước **không lưu thẳng vào nhật ký từ hội thoại**: hội thoại chỉ thu thập sản phẩm/liều/phạm vi/thời điểm rồi chuyển sang luồng **đọc nhãn + kiểm tra trước hành động** (4.1–4.8, 8.2) trước khi ghi nhật ký và mở cửa sổ an toàn. Biểu mẫu nhập tay vẫn là lựa chọn thay thế; người thích gõ/chạm vẫn dùng được.

**Luồng chuẩn 7 bước:**

| Bước                                 | Hệ thống làm gì                                                                                                                                                                                                                                                                            | Người dùng thấy gì                                                                                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Ngữ cảnh + nhận câu nói           | Nhận giọng nói/chữ/chạm chip/ảnh; lấy ngữ cảnh: hộ, trang trại, khu vực, vị trí, ngày giờ theo giờ Việt Nam, đơn vị vùng, mục tiêu, cây/con/ao đang có, màn hình hiện tại                                                                                                                  | Nút micro lớn / ô chat / chip câu hỏi gợi ý; hiển thị "Đang nghe…" và bản chữ nháp nếu cần                                                                                               |
| 2. Hiểu ý định & nhận diện thông tin | Phân loại việc người dùng muốn ghi (trồng luống mới, ghi nhật ký, tạo nhắc việc, ghi thu hoạch…); nhận diện các thông tin đã nói, giữ liên kết với câu gốc; nhận diện nhiều ý trong một câu                                                                                                | Không bắt xác nhận từng chữ; AI ghi nhận ngắn ("Dạ, em ghi nhận hôm nay mình trồng 1 luống rau cải")                                                                                     |
| 3. Đối chiếu & kiểm tra dữ liệu      | Chuẩn hóa tên cây/con/vật tư/tên gọi địa phương, đơn vị vùng, ngày tương đối; kiểm tra mơ hồ, trùng với dữ liệu hiện có, mâu thuẫn; xác định thông tin bắt buộc còn thiếu                                                                                                                  | Nếu chắc chắn → chỉ hỏi thông tin còn thiếu; nếu mơ hồ → chip ứng viên tối đa 3–4; nếu không khớp → ghi "không rõ"/đề nghị chụp ảnh, không tự đoán                                       |
| 4. Hỏi bổ sung tối thiểu             | Chọn thông tin quan trọng nhất còn thiếu theo mức ưu tiên (an toàn → nhận dạng → quy mô → tùy chọn); **mỗi lượt chỉ 1 câu**; tối đa 2–4 câu cho lượt tạo cơ bản `[cần chốt]`; luôn có "Không biết/Để sau"                                                                                  | Câu hỏi ngắn ≤ 15 từ + chip lớn + nút giọng nói; nghe đọc; không hỏi lại thông tin đã trả lời; hết 2 lần không hiểu → chuyển chip/bàn phím/biểu mẫu                                      |
| 5. Thẻ xác nhận trước khi lưu        | Tổng hợp mọi thứ sẽ tạo/sửa (trang trại, khu vực, cây/đàn/ao, nhật ký, nhắc việc, thu hoạch), đánh dấu giá trị suy từ ngữ cảnh, giá trị mặc định, giá trị ước tính (`~`), thông tin thiếu (`?`), lịch/nhắc sẽ sinh; nêu rõ nếu loài chưa có quy trình                                      | Thẻ tóm tắt 3–5 dòng + nút **\[Đúng, lưu\]** (CTA chính) · **\[Sửa\]** · **\[Hủy\]**; chạm "Sửa" mở từng thông tin bằng chip/giọng nói, không bắt sửa cả biểu mẫu; nghe đọc thẻ xác nhận |
| 6. Lưu trọn gói                      | Bộ quy tắc nghiệp vụ kiểm tra dữ liệu, quyền, ràng buộc và quy tắc an toàn; lưu tất cả bản ghi của một lần ghi thành một gói trọn vẹn, chống tạo trùng khi bấm lại/mất mạng; chỉ sinh nhắc việc từ quy trình đã duyệt của vùng; không tạo lịch/khuyến nghị hóa chất cho loài chưa xác minh | Trạng thái "Đang lưu…" ngắn; lỗi diễn đạt bằng lời người hiểu được + nút sửa, không để dữ liệu dở dang                                                                                   |
| 7. Sau khi lưu                       | Trả tên bản ghi đã tạo, cập nhật nhật ký/lịch/tổng quan; ghi lịch sử phiên để kiểm toán; không giữ audio thô lâu hơn cần thiết                                                                                                                                                             | "Đã lưu vào Trang trại" + tóm tắt 1 dòng + "Xem lịch chăm sóc" / "Hoàn tác" (tạo bản điều chỉnh nếu còn trong thời hạn); nghe đọc                                                        |

**Chính sách hỏi tối thiểu (áp dụng cho mọi loại việc ghi dữ liệu):**

- **Một câu hỏi mỗi lượt**, câu hỏi đóng/ước lượng được; trả lời bằng chip, số bước chạm, giọng nói, ảnh hoặc GPS. Không đặt 2 câu trong một bong bóng; không hỏi thông tin đã có hoặc đã suy chắc từ ngữ cảnh mà không nêu lý do.
- **Ưu tiên thông tin cần cho hành động/kết luận an toàn**, sau đó thông tin làm hồ sơ cá nhân hóa tốt hơn, cuối cùng thông tin mô tả tùy chọn. Thông tin tùy chọn không có câu trả lời được ghi "không rõ/để sau"; không bắt người dùng đoán.
- **Luôn có "Không biết / Để sau"**; tôn trọng ngay khi người dùng nói "thôi/để sau/hủy" — không hỏi lại trong cùng phiên. Thông tin an toàn bắt buộc thiếu thì không kết luận an toàn (BR-PHI-02, BR-DC-02), nhưng vẫn có thể lưu bản nháp/phần không an toàn với nhãn rõ.
- **Không tự đoán khi mơ hồ:** tên loài (“rau cải” có thể là cải ngọt/cải xanh/cải bẹ), giống, tên thuốc, đơn vị vùng (“sào”), thời gian không khớp, thực thể trùng tên → hỏi lại bằng chip ứng viên (tối đa 4) hoặc đề nghị chụp nhãn/ảnh; không tự chọn phương án đầu khi độ tin cậy dưới ngưỡng (chi tiết ngưỡng tại `docs/ke-hoach-ky-thuat.md` §2.1).
- **Giá trị lấy từ ngữ cảnh/mặc định được tính là "suy đoán có kiểm chứng":** vd ngày hôm nay, trang trại đang mở, loại nền thích hợp từ loại cây/con đang xem; phải hiển thị trong thẻ xác nhận và sửa được. Không mặc định các giá trị ảnh hưởng an toàn như tên thuốc, hoạt chất, liều, thời điểm dùng, số con, trọng lượng, thể tích ao.
- **Câu nhiều ý:** tách thành nhiều mục cần lưu (“trồng cải xong chiều tưới nửa luống” → việc trồng luống mới + nhật ký tưới), xác nhận theo nhóm, không bắt nói lại; sửa một thông tin phải cập nhật/xóa các giá trị suy diễn phụ thuộc (vd đổi loài → tính lại nhắc quy trình chưa lưu).
- **Độ dài & dừng:** đạt giới hạn câu hỏi (mặc định 2–4 câu cho một lượt tạo cơ bản), hiển thị thẻ xác nhận với thông tin còn thiếu đánh dấu `?`; cho phép lưu phần chắc chắn nếu không phải thông tin an toàn; người dùng có thể bổ sung sau. Không biến tương tác thành biểu mẫu 10 câu.
- **Fallback:** micro lỗi/ồn/chưa cấp quyền → sau tối đa 2 lần thử chuyển chip + bàn phím + biểu mẫu; luôn có lối gõ tay hoàn chỉnh; offline dùng chip nhật ký nhanh hoặc ghi âm chờ mạng (không tự lưu bản ghi âm chưa được chuyển lời & xác nhận).

**Thông tin tối thiểu theo loại dữ liệu (R1/R2):**

| Loại dữ liệu           | Thông tin tối thiểu để lưu (hoặc suy từ ngữ cảnh + xác nhận)                                                                                   | Thông tin nên hỏi nếu rẻ/thiếu                                                                                      | Mặc định/nguồn                                                                                           | Ghi chú an toàn                                                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trồng luống/cây mới    | Loài/cây (chuẩn hóa), ngày bắt đầu (hoặc “hôm nay”); trang trại/vị trí (ngữ cảnh hoặc hỏi 1 lần); loại khu vực nếu người dùng đã nêu (“luống”) | Giống, diện tích (`m²`/sào/công hoặc dài×rộng), số gốc/cây, phương thức (gieo hạt/trồng cây con), mục đích (ăn/bán) | Trang trại/ngày hôm nay/loại khu vực từ câu; giống “không rõ” nếu bỏ qua; diện tích ước tính có nhãn `~` | Không suy diễn “1 luống” thành diện tích; diện tích không có không cản tạo lịch cơ bản nhưng cảnh báo thiếu khi tính liều/bón                            |
| Tạo đàn mới (R1 gà)    | Loài, mục đích (thịt/trứng/giống), số con ban đầu, ngày bắt đầu/ngày tuổi hoặc ngày nhập; trang trại                                           | Giống, trọng lượng TB hoặc “chưa cân”, tình trạng tiêm phòng đã có                                                  | Nếu chỉ biết “mua về hôm nay/đã lớn” → lưu ngày nhập + tuổi ước tính có nhãn                             | Thông tin an toàn: số con, loài/mục đích; không suy đoán trọng lượng chính xác từ lời nói; dùng ước tính có nhãn                                         |
| Thả lứa ao mới (R2)    | Loại ao/bể, diện tích, độ sâu nước TB (để tính thể tích), loài, ngày thả, số lượng/cỡ giống; trang trại                                        | Sục khí, nguồn nước, trọng lượng TB                                                                                 | Không có độ sâu → để trống và cảnh báo chưa tính được thể tích/liều                                      | Không tự điền thể tích/liều khi thiếu diện tích hoặc độ sâu                                                                                              |
| Ghi nhật ký thường     | Loại sự kiện, đối tượng/khu vực, ngày (hoặc “hôm nay”); với cho ăn: số lượng + đơn vị; với thu trứng/sữa: số lượng                             | Giờ (nếu có), ghi chú, ảnh, chi phí                                                                                 | Ngày hôm nay; đối tượng đang xem; chỉ ghi ngày nếu không nói giờ                                         | Với phun/bón/dùng thuốc/tiêm: không lưu thẳng; chuyển luồng nhãn + kiểm tra trước hành động; thiếu sản phẩm/liều → tối đa mức B, không mở cửa sổ an toàn |
| Tạo nhắc việc          | Việc cần làm, đối tượng, ngày/giờ; lặp lại nếu có                                                                                              | Ghi chú, nhắc trước, người phụ trách                                                                                | Ngày hôm nay/ngày mai theo câu; nhắc mặc định theo cấu hình                                              | Việc bón/phun/dùng thuốc khi mở vẫn qua kiểm tra trước hành động (BR-CAL-02)                                                                             |
| Ghi thu hoạch/xuất bán | Đối tượng/đơn vị, ngày, sản lượng + đơn vị; mục đích nếu có                                                                                    | Chất lượng, ảnh, giá bán (R2), mục đích ăn/bán/biếu                                                                 | Ngày hôm nay; đơn vị mặc định theo vùng (kg/quả/con) và xác nhận                                         | Không kết luận An toàn từ hội thoại nếu chưa qua kiểm tra trước thu hoạch (6.3)                                                                          |
| Cập nhật hồ sơ hộ      | Vị trí (Tỉnh/Xã hoặc GPS, 1 lần), mục tiêu/người cần chú ý (chọn nhanh)                                                                        | Tên trang trại, đơn vị đo, tiếng Việt/ngôn ngữ                                                                      | Lấy từ hồ sơ hiện có; chỉ hỏi phần thay đổi                                                              | Vị trí chỉ lưu cấp cần thiết + tọa độ làm tròn (BR-OB-02)                                                                                                |

**Ví dụ xuyên suốt — “Hôm nay tôi vừa trồng 1 luống rau cải”** (bối cảnh: hộ đã có Trang trại “Vườn nhà cô Lan”, Uy Nỗ, Đông Anh, Hà Nội; hôm nay 15/12/2026; vùng Đồng bằng Bắc Bộ):

1. **Hiểu ban đầu:** người dùng muốn tạo việc trồng mới; ngày bắt đầu hôm nay 15/12/2026 (chưa nói giờ); “1 luống” là **1 khu vực loại luống**, không phải diện tích; loài cây “rau cải” còn **mơ hồ** giữa cải ngọt/cải xanh/cải bẹ (lấy từ danh mục/tên gọi vùng, không tự chọn); trang trại lấy từ ngữ cảnh (“Vườn nhà cô Lan”); chưa biết giống, diện tích, số gốc, phương thức trồng.
2. **Hỏi bổ sung (mỗi lượt 1 câu, trả lời bằng chip/giọng nói):**

| Lượt                                     | AI hỏi                                                                | Chip / lựa chọn                                                | Người dùng trả lời                            | Thông tin cập nhật                                                                    |
| ---------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1                                        | “Dạ, em ghi nhận hôm nay mình trồng 1 luống rau cải. Loại cải nào ạ?” | Cải ngọt · Cải xanh · Cải bẹ · Loại khác                       | Chọn **Cải ngọt** (hoặc nói)                  | Loại cải = Cải ngọt; ưu tiên tên gọi địa phương; bỏ câu hỏi lặp                       |
| 2                                        | “Cải ngọt giống gì ạ? Không nhớ cô bấm Để sau.”                       | Các giống có trong danh mục vùng (ưu tiên) · Khác · **Để sau** | Chọn **Để sau** (hoặc nói “không rõ”)         | Giống = để sau; không tự đoán giống                                                   |
| 3                                        | “Luống này rộng khoảng bao nhiêu mét vuông, hay cô trồng mấy gốc?”    | \~10 m² · \~20 m² · Tính theo gốc · **Để sau**                 | Nói **“khoảng 10 mét vuông”**                 | Diện tích ≈ 10 m² (ước tính); số gốc để trống; hiển thị `~10 m²`                      |
| 4 (chỉ hỏi nếu quy trình vùng phân biệt) | “Cô gieo hạt hay trồng cây con ạ?”                                    | Gieo hạt · Trồng cây con · **Không nhớ**                       | Chọn **Gieo hạt** (hoặc “không nhớ” → để sau) | Phương thức = gieo hạt; nếu quy trình vùng không khác lịch giữa 2 cách thì bỏ câu này |

> Nếu quy trình vùng không cần phân biệt cách trồng, AI chỉ hỏi 3 câu (loại cải → giống → diện tích). Nếu người dùng nói ngay “cải ngọt, khoảng 10 mét vuông, giống địa phương” trong câu đầu, các thông tin này được điền từ lời nói và AI bỏ qua câu hỏi tương ứng — **không hỏi lại điều đã nói**.

3. **Thẻ xác nhận (trước khi lưu):**

```text
Em sẽ lưu vào Vườn nhà cô Lan (Uy Nỗ, Đông Anh):
+ Luống mới: Luống cải ngọt 1 — ~10 m² (ước tính)
+ Cây trồng: Cải ngọt — giống: để sau — gieo hạt — trồng hôm nay 15/12/2026
+ Nhật ký: Trồng cải ngọt · 15/12/2026 (không ghi giờ)
+ Nhắc việc: [chỉ hiển thị nếu quy trình vùng đã duyệt có mốc phù hợp]
[Đúng, lưu]   [Sửa]   [Hủy]
```

4. **Sau khi bấm “Đúng, lưu”:** hệ thống lưu trọn gói Khu vực mới “Luống cải ngọt 1” (loại luống, ~10 m² ước tính), Cây trồng Cải ngọt (giống để sau, gieo hạt, bắt đầu 15/12/2026) và Nhật ký Trồng cải ngọt ngày 15/12/2026 (không ghi giờ); nhắc việc chỉ sinh từ quy trình mẫu đã duyệt của vùng. Không mở cửa sổ an toàn vì đây không phải hành động dùng thuốc. Phản hồi: _“Đã lưu: Luống cải ngọt 1 · Cải ngọt · trồng hôm nay. Cô muốn xem lịch chăm sóc không?”_ kèm nút nghe đọc/xem lịch.

**Các nhánh xử lý & ngoại lệ của ví dụ trên:**

- **Chưa có trang trại/vị trí:** sau khi hiểu câu, AI hỏi đúng 1 lần _“Để lưu vào trang trại, nhà mình ở xã nào ạ?”_ với nút **[Dùng vị trí hiện tại]** + chọn Tỉnh/Xã; không tạo trang trại chính thức khi thiếu vị trí, giữ bản nháp để tiếp tục; người dùng vẫn có thể hỏi AI ngay mà không bị chặn.
- **Đã có luống tên tương tự:** so khớp tên/loài/khu vực; nếu trùng/độ khớp cao → hỏi _“Đã có Luống cải ngọt — thêm vụ mới vào luống đó hay tạo luống mới?”_ (2 chip + Hủy); không tự tạo bản ghi trùng.
- **Loài ngoài danh mục / tên địa phương lạ:** tra từ điển tên gọi địa phương + biến thể giọng nói; vẫn không khớp → cho phép lưu cây với trạng thái “chưa xác minh/chưa có quy trình” và tên người dùng nói; **không** tạo lịch, không đưa khuyến nghị hóa chất; thông báo _“Chưa có quy trình cho loại này, cô có thể hỏi khuyến nông/chuyên gia”_.
- **Người dùng sửa giữa luồng:** _“à không phải cải ngọt, cải bẹ”_ → cập nhật thông tin, xóa các giá trị suy diễn phụ thuộc (giống, gợi ý lịch chưa lưu), hỏi lại chỉ thông tin bị ảnh hưởng, không tạo hai bản ghi.
- **Nghe không rõ / ồn / mic lỗi:** tối đa 2 lần thử lại với câu ngắn hơn; sau đó chuyển sang chip + bàn phím/biểu mẫu; tuyệt đối không đoán bừa số đo diện tích/số gốc.
- **Nhiều ý trong một câu:** _“Hôm nay trồng 1 luống cải ngọt, chiều tưới nửa luống”_ → tách 2 mục cần lưu (tạo luống/cây + nhật ký tưới), xác nhận gộp; mỗi mục vẫn hỏi tối thiểu thông tin thiếu.
- **Không có mạng/offline:** cho chọn chip tạo nhật ký nhanh theo mẫu tối giản hoặc ghi âm vào hàng đợi chờ mạng; khi có mạng mới chuyển thành câu hỏi/xác nhận rồi lưu; không tự lưu từ bản ghi âm chưa xác nhận.
- **Không muốn trả lời thêm:** người dùng bấm **Để sau/Hủy** → lưu phần chắc chắn nếu không phải thông tin an toàn (vd vẫn tạo luống/cây với giống để sau, diện tích trống) và hiển thị `?` trong chi tiết; nếu thiếu thông tin an toàn bắt buộc thì **không kết luận An toàn** — có thể lưu bản ghi với trạng thái “chưa xác minh” và cảnh báo (trừ khi chính sách cấm lưu) hoặc giữ bản nháp chờ bổ sung.

> Chi tiết kỹ thuật của luồng này (thuật toán hỏi, ngưỡng tin cậy, mô hình dữ liệu bản nháp, API/state machine, xử lý lỗi/offline, test vector CV1–CV12): xem `docs/ke-hoach-ky-thuat.md` §1–§3.

---

## 8. Danh mục quy tắc nghiệp vụ hợp nhất

> Quy tắc giữ nguyên mã cũ để đối chiếu lịch sử; mã đánh dấu `[mới]` là bổ sung khi hợp nhất với mock DS v2 và chuẩn hóa toán. Mọi ngưỡng `[cần chốt]` nằm trong bộ tham số có phiên bản, lưu cùng `DECISION_CHECK`.

### 8.1 Onboarding, hộ gia đình & AI / tri thức / vùng

| Mã               | Quy tắc                                                                                                                                                                                                                                               |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-OB-01         | Mọi bước wizard (trừ ràng buộc tối thiểu 1 đơn vị sản xuất khi đã chọn "Khai báo") đều có thể bỏ qua; bổ sung sau tại Trang trại.                                                                                                                     |
| BR-OB-02         | Vị trí: GPS (xin quyền) hoặc chọn **Tỉnh/Xã** (chính quyền 2 cấp từ 01/07/2025, không cấp huyện). Chỉ lưu mức tỉnh/xã + tọa độ làm tròn; dùng cho thời tiết, thời vụ, dữ liệu vùng.                                                                   |
| BR-OB-03         | Hồ sơ tối thiểu để kích hoạt cá nhân hóa = **vị trí + 1 đơn vị sản xuất** (loại cây/con + ngày trồng/thả hoặc giai đoạn ước lượng). 3 câu lõi cho người mới: xã nào · trồng/nuôi gì · quy mô & từ khi nào.                                            |
| BR-OB-04         | Người dùng "Dùng ngay": AI chỉ hỏi tối đa 2 câu để lấy ngữ cảnh trước khi trả lời; không chặn câu trả lời.                                                                                                                                            |
| BR-OB-05         | Mục tiêu quyết định trọng số gợi ý: ăn sạch cho gia đình → ưu tiên sinh học, cảnh báo cách ly chặt; tăng năng suất → ưu tiên lịch bón, chi phí; có bán → gợi ý hồ sơ nguồn gốc khi R3 mở; hữu cơ → ưu tiên biện pháp sinh học, không phải chứng nhận. |
| BR-OB-06         | Hồ sơ tối thiểu để cá nhân hóa: vị trí + **1 đơn vị sản xuất bất kỳ** (cây, đàn hoặc lứa cá).                                                                                                                                                         |
| BR-OB-07         | Ngày tuổi/ngày nuôi tự tăng mỗi ngày; người dùng chỉ khai báo một lần.                                                                                                                                                                                |
| BR-OB-08         | Hộ có ≥ 2 lĩnh vực → bật chế độ "Hôm nay" gộp việc, cảnh báo của cả vườn – chuồng – ao; chip lọc `Tất cả / Trồng trọt / Chăn nuôi / Thủy sản` ở Trang chủ, Trang trại, Nhật ký, Lịch, Sổ đàn.                                                         |
| BR-OB-09 `[mới]` | Trẻ nhỏ, người cao tuổi, phụ nữ mang thai lưu trong hồ sơ hộ; dùng nâng mức cảnh báo, ưu tiên biện pháp sinh học và tách ngày dùng an toàn cho người lớn/nhóm nhạy cảm.                                                                               |
| BR-OB-10 `[mới]` | UI giữ wizard 5 bước theo mock (bước 1 vị trí, 2 loại hình sản xuất, 3 cây/con, 4 chi tiết, 5 mục tiêu) nhưng bỏ qua được; nhập giọng nói/ảnh; "Dùng ngay" không bắt buộc khai báo.                                                                   |
| BR-AI-01         | AI **không bao giờ** gợi ý hoạt chất cấm hoặc ngoài danh mục được phép, kể cả khi người dùng hỏi trực tiếp; lọc đầu ra chặn nội dung cấm.                                                                                                             |
| BR-AI-02         | Gợi ý hóa học phải kèm thời gian cách ly/ngưng thuốc và cảnh báo nếu cây/con sắp thu hoạch/xuất bán so với ngày dự kiến.                                                                                                                              |
| BR-AI-03         | Dưới ngưỡng tin cậy cấu hình (`T_high`, `T_low`, biên top-1/top-2) → không đưa phác đồ hóa học; chỉ biện pháp an toàn + đề nghị chụp thêm/hỏi chuyên gia/cộng đồng.                                                                                   |
| BR-AI-04         | Kết quả chẩn đoán lưu vào lịch sử của đơn vị sản xuất và là đầu vào cho Báo cáo sức khỏe/rủi ro.                                                                                                                                                      |
| BR-AI-05         | Người dùng đánh giá _Hữu ích / Không đúng / Đúng / Sai_ → ghi log cải thiện mô hình; phản hồi "Không đúng" đưa mục tri thức liên quan vào hàng đợi rà soát.                                                                                           |
| BR-KB-01         | AI chỉ trả lời dựa trên mục tri thức **đã duyệt** trong kho tri thức; kiến thức chung của mô hình chỉ dùng để hiểu câu hỏi, hỏi lại, diễn đạt.                                                                                                        |
| BR-KB-02         | Thuốc, liều, thời gian cách ly/ngưng thuốc, lịch tiêm phòng, kết luận an toàn chỉ lấy từ dữ liệu có cấu trúc; không bao giờ do AI tự sinh.                                                                                                            |
| BR-KB-03         | Mỗi câu trả lời có phần **Nguồn**: tên nguồn, phạm vi vùng áp dụng, ngày cập nhật.                                                                                                                                                                    |
| BR-KB-04         | Ba trường hợp trả lời: (a) Có dữ liệu → trả lời + nguồn; (b) Có một phần → trả lời phần có, nói rõ phần chưa có; (c) Không có → "Hệ thống chưa có thông tin về việc này" + gợi ý khuyến nông/thú y xã + ghi nhận câu hỏi.                             |
| BR-KB-05         | Chẩn đoán ảnh chỉ trả về sâu bệnh/vật nuôi **có trong danh mục**, mỗi loại gắn mục tri thức biện pháp; ngoài danh mục hoặc tin cậy thấp → xử lý như (c) hoặc danh sách khả năng không phác đồ hóa học.                                                |
| BR-KB-06         | Dữ liệu theo vùng được ưu tiên hơn toàn quốc; câu trả lời phải nói rõ đang dùng dữ liệu cấp nào.                                                                                                                                                      |
| BR-KB-07         | Chỉ mục tri thức trạng thái **Đã duyệt** và **còn hiệu lực** mới được AI dùng.                                                                                                                                                                        |
| BR-KB-08         | Lưu vết mỗi câu trả lời: câu hỏi, vùng, các mục tri thức đã dùng (mã + phiên bản), loại trả lời (a/b/c), phản hồi người dùng.                                                                                                                         |
| BR-KB-09         | Vai trò: Biên tập viên (nhập liệu) · Chuyên gia nông học/thú y/thủy sản (duyệt đúng lĩnh vực) · Quản trị (phân quyền, cấu hình vùng). Người nhập không tự duyệt bài của mình.                                                                         |
| BR-KB-10         | Mỗi mục tri thức có: đối tượng (cây/con), chủ đề, giai đoạn, phạm vi vùng, nguồn, ngày hiệu lực, ngày rà soát tiếp theo, người duyệt, phiên bản, trạng thái.                                                                                          |
| BR-KB-11         | Vật tư bị loại khỏi danh mục được phép → các mục liên quan tự chuyển **Hết hiệu lực**; người dùng đã ghi dùng vật tư đó gần đây nhận thông báo.                                                                                                       |
| BR-KB-12         | Danh sách câu hỏi chưa có dữ liệu gom theo chủ đề × vùng × số lần hỏi → ưu tiên bổ sung dữ liệu cho biên tập viên.                                                                                                                                    |
| BR-KB-13         | Phản hồi "Không đúng" từ người dùng → đưa mục tri thức liên quan vào hàng đợi rà soát.                                                                                                                                                                |
| BR-KB-14 `[mới]` | Độ tin cậy chẩn đoán là xác suất đã hiệu chỉnh theo bộ dữ liệu vùng, lưu phiên bản ngưỡng `T_high/T_low/Δ_min`; ba dải cao/trung bình/thấp áp dụng thống nhất cho cây, vật nuôi, cá; ngưỡng cảnh báo đỏ dịch bệnh ưu tiên hơn độ tin cậy ảnh.         |
| BR-RG-01         | Dữ liệu theo vị trí đã khai báo của trang trại, không theo vị trí điện thoại lúc hỏi. Chưa khai báo → dùng vị trí hiện tại (nếu cho phép) hoặc hỏi "Nhà ở xã nào?".                                                                                   |
| BR-RG-02         | Khi chỉ có dữ liệu toàn quốc, câu trả lời ghi: "Đây là hướng dẫn chung, chưa có hướng dẫn riêng cho vùng mình."                                                                                                                                       |
| BR-RG-03         | Mỗi vùng có mức độ phủ dữ liệu theo nhóm tính năng (quy trình, sâu bệnh, thời vụ, giá, danh bạ). Tính năng vùng chưa có dữ liệu thì ẩn hoặc chuyển sang dữ liệu cấp trên kèm ghi chú, không hiển thị nội dung trống.                                  |
| BR-RG-04         | Ra mắt theo vùng thí điểm có dữ liệu đầy đủ; người dùng ngoài vùng vẫn dùng được với dữ liệu toàn quốc và được thông báo.                                                                                                                             |
| BR-RG-05         | Mọi tên cây, con, sâu bệnh, vật tư đều có tên chuẩn + tên địa phương; AI chuẩn hóa về tên chuẩn để tìm dữ liệu.                                                                                                                                       |
| BR-RG-06         | Khi trả lời, hiển thị tên quen dùng ở vùng của người dùng (kèm tên chuẩn trong ngoặc nếu cần).                                                                                                                                                        |
| BR-RG-07         | Đơn vị diện tích hiển thị theo vùng; liều pha luôn quy về bình 16 lít hoặc lít nước uống cho N con; giá trị quy đổi nằm trong `UNIT_CONVERSION`.                                                                                                      |
| BR-RG-08 `[mới]` | Bảng ánh xạ tỉnh → vùng và ghi đè vùng cấp xã là dữ liệu cấu hình trong back-office, không hard-code; đơn vị đo dân gian (sào/công/nắp/thìa) quy đổi theo vùng và theo nhà sản xuất khi nhãn quy định.                                                |

### 8.2 Kiểm tra trước hành động, lịch, cửa sổ an toàn, thu hoạch, truy xuất, dinh dưỡng

| Mã                | Quy tắc                                                                                                                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| BR-DC-01          | Hành động **Tưới** không cần vật tư; chỉ đánh giá theo thời tiết, loại vườn, lần tưới gần nhất.                                                                                                                                                                                                        |
| BR-DC-02          | Vật tư không đọc được nhãn và không có trong CSDL → kết luận tối đa **B**, yêu cầu bổ sung thông tin.                                                                                                                                                                                                  |
| BR-DC-03          | Mỗi lý do hiển thị kèm **mã lý do** và **hướng khắc phục** (VD: "Lùi sang sáng 18/12, dự báo hết mưa").                                                                                                                                                                                                |
| BR-DC-04          | Người dùng vẫn có thể ghi nhật ký khi kết quả là C — hệ thống ghi nhận _"thực hiện dù có cảnh báo"_ và áp dụng đầy đủ thời gian cách ly/ngưng thuốc (nếu có).                                                                                                                                          |
| BR-DC-05          | Lưu toàn bộ input + kết quả mỗi lần kiểm tra (`DECISION_CHECK`) gồm phiên bản rule pack, KB, tham số để truy vết.                                                                                                                                                                                      |
| BR-DC-06 `[mới]`  | Mưa/gió/nhiệt độ tại thời điểm dự định là **B** nếu tìm được khung giờ thay thế an toàn trong cửa sổ 24–48h và đề xuất khung đó; là **C** nếu không có khung thay thế hoặc người dùng cố định thời điểm/công việc không thể dời.                                                                       |
| BR-DC-07 `[mới]`  | Phân mức A/B/C theo logic hạng (cứng > mềm/thiếu dữ liệu > đạt), không dùng điểm trung bình/trọng số; LLM không được nâng mức kết luận.                                                                                                                                                                |
| BR-CAL-01         | Quy trình trồng/nuôi mẫu là template theo loài/cây × vùng khí hậu, mốc tính theo "ngày sau trồng/ngày nuôi/ngày thả".                                                                                                                                                                                  |
| BR-CAL-02         | Nhắc nhở loại Bón/Phun/Dùng thuốc khi mở ra luôn đi qua **Kiểm tra trước hành động** — không ghi thẳng nhật ký.                                                                                                                                                                                        |
| BR-CAL-03         | Thời tiết bất lợi → **đề xuất** dời lịch, không tự động dời (người dùng quyết định).                                                                                                                                                                                                                   |
| BR-CAL-04         | Người dùng tạo nhắc nhở tự do: loại việc, đối tượng, lặp lại ngày/tuần/theo giai đoạn, giờ nhắc, có/không tự bỏ qua khi mưa, nhắc thành viên khác.                                                                                                                                                     |
| BR-CAL-05         | Gom nhắc nhở cùng ngày thành **1 thông báo buổi sáng** để tránh làm phiền (cấu hình được); tối đa 2–3 việc/ngày theo quy trình.                                                                                                                                                                        |
| BR-PHI-01         | Thời gian cách ly lấy từ nhãn/CSDL vật tư theo đúng cây đăng ký; nếu nhãn ghi khác nhau theo cây → lấy giá trị của cây tương ứng, không có → lấy giá trị **dài nhất**. Giá trị chọn theo thứ tự: loài/cây chính xác → nhóm cây → giá trị dài nhất trên nhãn → thiếu dữ liệu.                           |
| BR-PHI-02         | Không xác định được thời gian cách ly/ngưng thuốc → **không bao giờ** kết luận "An toàn"; yêu cầu bổ sung hoặc áp dụng mặc định thận trọng (chưa có giá trị mặc định chính thức `[cần chốt]`).                                                                                                         |
| BR-PHI-03         | Phạm vi áp dụng theo phạm vi phun/dùng: một cây / một luống / cả vườn / một đàn / cả ao; cửa sổ gắn đúng phạm vi.                                                                                                                                                                                      |
| BR-PHI-04         | Thông báo: khi bắt đầu cách ly/ngưng thuốc, trước 1 ngày hết, và đúng/ngay sau thời điểm hết (không gửi sớm trước thời điểm an toàn thực tế).                                                                                                                                                          |
| BR-PHI-05         | Sửa/xóa nhật ký phun/dùng thuốc → tính lại cửa sổ an toàn; lưu lịch sử chỉnh sửa (không xóa cứng).                                                                                                                                                                                                     |
| BR-PHI-06 `[mới]` | Mốc an toàn tính theo thời gian thực: `end_at = event_at + N × 24h` theo múi giờ `Asia/Ho_Chi_Minh`; nếu chỉ nhập ngày không giờ, mặc định event\_at = 23:59 ngày đó (bảo thủ). Với đàn dùng nhiều ngày, event\_at là thời điểm liều cuối cùng.                                                        |
| BR-HV-01          | Kết quả kiểm tra trước thu hoạch/xuất bán luôn kèm câu miễn trừ: _"Đánh giá sơ bộ dựa trên thông tin bạn đã ghi, không thay thế xét nghiệm dư lượng."_                                                                                                                                                 |
| BR-HV-02          | Hiển thị **mức độ đầy đủ dữ liệu** (VD: "Nhật ký vụ này đầy đủ 80%") để người dùng hiểu độ tin cậy.                                                                                                                                                                                                    |
| BR-HV-03          | Người dùng "Dùng ngay" (không nhật ký) hỏi "thu hoạch được chưa" → AI hỏi lần phun/dùng thuốc gần nhất (thuốc gì, ngày nào), tính tạm, mời ghi nhật ký.                                                                                                                                                |
| BR-HV-04          | Sau kết quả An toàn → CTA _Ghi nhận thu hoạch/xuất bán_: sản lượng, ngày giờ, ảnh, chất lượng, mục đích → cập nhật năng suất/chi phí, gợi ý thực đơn (R2/R3), mời tạo hồ sơ nguồn gốc (R3).                                                                                                            |
| BR-HV-05 `[mới]`  | Độ đầy đủ dữ liệu tính theo công thức trọng số trường bắt buộc (mục 10.3), chuẩn hóa 0–100%; dưới ngưỡng an toàn `[cần chốt]` không được kết luận An toàn (tối đa "Cần chú ý"); dữ liệu ngày không giờ ở sát mốc được xử lý như "sát mốc" → Cần chú ý.                                                 |
| BR-HV-06 `[mới]`  | Khi phát hiện cộng dồn nhiều hoạt chất trong cửa sổ gần (`[cần chốt]`, ví dụ 14 ngày) hoặc có dấu hiệu tồn dư cộng dồn, hộ có trẻ nhỏ/người cao tuổi/bà bầu được khuyến cáo chờ thêm 1–2 ngày `[cần chốt]` cho nhóm nhạy cảm; kết quả hiển thị tách ngày người lớn/nhóm nhạy cảm và ở mức "Cần chú ý". |
| BR-TR-01          | Hồ sơ nguồn gốc tổng hợp tự động theo lô thu hoạch: cây/giống/đàn/ao, ngày trồng/thả, vật tư đã dùng (tên, ngày, liều), ngày hết cách ly/ngưng thuốc, ngày thu hoạch, ảnh.                                                                                                                             |
| BR-TR-02          | Người dùng chọn trường công khai; mặc định ẩn vị trí chính xác và thông tin cá nhân.                                                                                                                                                                                                                   |
| BR-TR-03          | Trang công khai khi quét QR phải ghi rõ: _"Thông tin do người trồng tự khai báo"_ — không trình bày như chứng nhận.                                                                                                                                                                                    |
| BR-TR-04          | Hồ sơ đã chia sẻ là ảnh chụp (snapshot) tại thời điểm tạo; sửa nhật ký sau đó tạo phiên bản mới, có đánh dấu.                                                                                                                                                                                          |
| BR-NU-01          | Gợi ý thực đơn ưu tiên nông sản vừa thu hoạch và đã qua kiểm tra an toàn (khi mở thực đơn R2/R3).                                                                                                                                                                                                      |
| BR-NU-02          | Nội dung dinh dưỡng mang tính kiến thức chung, không đưa tuyên bố chữa bệnh.                                                                                                                                                                                                                           |
| BR-NU-03          | Có thể lọc theo nhu cầu bữa ăn (trẻ nhỏ, người lớn tuổi, ăn chay, bà bầu, tiểu đường…) — khai báo tùy chọn trong Cá nhân.                                                                                                                                                                              |

### 8.3 Chăn nuôi, thủy sản & liên lĩnh vực

| Mã               | Quy tắc                                                                                                                                                                                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-LV-01         | Quản lý theo đàn/lứa (gia cầm, lợn thịt); cá thể (tai số, tên) là tùy chọn cho bò, dê, lợn nái.                                                                                                                                                                               |
| BR-LV-02         | Số con hiện có = số nhập ban đầu + nhập thêm − chết − loại − bán − giết mổ; mọi thay đổi là sự kiện có ngày, không sửa trực tiếp số con.                                                                                                                                      |
| BR-LV-03         | Template lịch tiêm phòng/chăm sóc do chuyên gia thú y duyệt, ghi rõ "tham khảo, theo hướng dẫn thú y địa phương"; người dùng chỉnh được ngày.                                                                                                                                 |
| BR-LV-04         | Cảnh báo đỏ khi tỷ lệ chết trong 24h vượt ngưỡng (theo loài, chuyên gia chốt) hoặc triệu chứng khớp danh sách bệnh nguy hiểm; AI không đưa phác đồ điều trị trong trường hợp này.                                                                                             |
| BR-LV-05         | AI không gợi ý kháng sinh để phòng bệnh hay kích thích tăng trưởng. Khi người dùng hỏi thuốc điều trị: ưu tiên biện pháp chăm sóc, khuyến nghị hỏi thú y; mức độ được nêu tên thuốc cụ thể `[cần chốt]` với chuyên gia thú y + pháp chế.                                      |
| BR-LV-06         | Thời gian ngưng thuốc lấy từ nhãn/CSDL theo loài và loại sản phẩm; không có giá trị riêng cho trứng/sữa mà nhãn không cho phép dùng trên vật nuôi đang đẻ/cho sữa → trứng/sữa không được kết luận an toàn.                                                                    |
| BR-LV-07         | Trứng/sữa thu trong thời gian ngưng thuốc: khi ghi nhận thu trứng/sữa hằng ngày, hệ thống tự gắn cờ "Không nên dùng" và gợi ý loại bỏ; không đưa vào gợi ý thực đơn.                                                                                                          |
| BR-LV-08         | Vật nuôi chết hoặc bệnh: không bao giờ kết luận an toàn để ăn/bán; hướng dẫn xử lý xác (chôn với vôi bột, xa nguồn nước) và báo thú y nếu nghi dịch.                                                                                                                          |
| BR-LV-09         | Không xác định được thời gian ngưng thuốc → áp dụng nguyên tắc như BR-PHI-02 (không kết luận an toàn).                                                                                                                                                                        |
| BR-LV-10         | Nhận dữ liệu cảnh báo dịch động vật theo tỉnh/xã (nguồn `[cần chốt]`, R3 nếu có) → thông báo cho hộ có loài liên quan trong bán kính/đơn vị hành chính.                                                                                                                       |
| BR-LV-11         | Nội dung cảnh báo: dịch gì, khu vực, việc cần làm ngay (an toàn sinh học: hạn chế ra vào, sát trùng, không mua con giống không rõ nguồn), nhắc tiêm phòng nếu có vắc-xin.                                                                                                     |
| BR-LV-12         | Nghi dịch nguy hiểm tại hộ → app hướng dẫn báo thú y địa phương (danh bạ thú y xã/tỉnh) — chủ vật nuôi có trách nhiệm khai báo theo quy định; app không tự gửi báo cáo thay người dùng nếu chưa có thỏa thuận.                                                                |
| BR-LV-13         | Bệnh có khả năng lây sang người (cúm gia cầm, liên cầu khuẩn ở lợn…) → cảnh báo sức khỏe gia đình: bảo hộ khi tiếp xúc, không giết mổ/ăn con bệnh, đi khám khi có triệu chứng sau tiếp xúc.                                                                                   |
| BR-LV-14         | Tính liều theo mg/kg thể trọng × tổng trọng lượng đàn (số con × trọng lượng TB) hoặc theo lượng nước uống/thức ăn/ngày tùy nhãn; hiển thị công thức để người dùng kiểm tra.                                                                                                   |
| BR-LV-15         | Trọng lượng TB lấy từ lần cân mẫu gần nhất; chưa cân → ước theo đường tăng trưởng chuẩn của giống, có ghi chú "ước tính".                                                                                                                                                     |
| BR-LV-16 `[mới]` | Tỷ lệ chết 24h = số chết trong 24h / số con hiện có; tỷ lệ bệnh = số con có dấu hiệu / số con hiện có. Ngưỡng cảnh báo đỏ theo loài × tuổi × vùng cấu hình trong rule pack; vượt ngưỡng hoặc khớp triệu chứng danh sách bệnh nguy hiểm → cảnh báo đỏ trước khi chẩn đoán ảnh. |
| BR-AQ-01         | Thể tích nước = diện tích × độ sâu nước TB; mọi liều hóa chất/thuốc xử lý nước tính theo thể tích này (trừ loại nhãn ghi liều theo diện tích bề mặt như vôi bột — áp dụng đơn vị nhãn). Thay đổi mực nước → cập nhật thể tích.                                                |
| BR-AQ-02         | Mật độ thả so với khuyến cáo theo loài × hình thức nuôi × có/không sục khí → cảnh báo nếu vượt.                                                                                                                                                                               |
| BR-AQ-03         | Chỉ số nước có ngưỡng an toàn/cảnh báo/nguy hiểm theo loài (chuyên gia chốt); ngoài ngưỡng → cảnh báo kèm việc nên làm theo thứ tự ưu tiên (sục khí, thay nước, giảm ăn trước; hóa chất sau).                                                                                 |
| BR-AQ-04         | AI đọc ảnh que/bộ test nước (so màu) → điền sẵn chỉ số, người dùng xác nhận; độ tin cậy thấp → yêu cầu nhập tay.                                                                                                                                                              |
| BR-AQ-05         | Lượng thức ăn gợi ý/ngày = sinh khối ước tính × % theo cỡ cá và nhiệt độ nước; giảm hoặc ngừng khi nước xấu, thời tiết xấu, cá bệnh.                                                                                                                                          |
| BR-AQ-06         | Sinh khối ước tính = số lượng còn lại ước tính × trọng lượng TB (cân mẫu); số lượng còn lại = số thả − hao hụt đã ghi − hao hụt ước tính theo tỷ lệ sống chuẩn (khi thiếu nhật ký; công thức mục 10.6).                                                                       |
| BR-AQ-07         | Thủy sản: ngưng thuốc áp dụng cho cả lứa trong ao/bể, vì không cách ly được từng con.                                                                                                                                                                                         |
| BR-AQ-08         | Cá chết hàng loạt → ưu tiên kiểm tra môi trường nước trước, sau đó mới xét bệnh; nghi bệnh → liên hệ cán bộ thủy sản/thú y.                                                                                                                                                   |
| BR-AQ-09         | Thời tiết có nguy cơ thiếu oxy → thông báo buổi tối hôm trước (không phải sáng hôm sau).                                                                                                                                                                                      |
| BR-AQ-10         | Aquaponics: thuốc/hóa chất dùng cho cá → rau trong cùng hệ cũng phải chờ hết thời gian ngưng (mặc định thận trọng, chuyên gia chốt).                                                                                                                                          |
| BR-X-01          | Phun thuốc BVTV ghi "độc với cá" khi vườn có ao/bể gần đó → kiểm tra trước khi phun nâng tối thiểu B: nhắc không phun khi gió hướng về ao, không rửa bình/đổ thuốc thừa xuống ao. Phun trong hệ aquaponics → C.                                                               |
| BR-X-02          | Phun thuốc "độc với ong" khi hộ nuôi ong hoặc cây đang ra hoa → nâng tối thiểu B, gợi ý phun chiều tối, che/đóng tổ.                                                                                                                                                          |
| BR-X-03          | Gia cầm thả vườn: khu vực/cây đang trong thời gian cách ly → nhắc không thả gia cầm vào; rau, cỏ, quả đang cách ly không dùng làm thức ăn cho vật nuôi/cá.                                                                                                                    |
| BR-X-04          | Bón phân chuồng cho rau: phân chưa ủ hoai → cảnh báo nguy cơ vi sinh, C với rau ăn sống/ăn lá sắp thu hoạch. Phân từ đàn đang dùng thuốc → ghi chú vào nhật ký vườn.                                                                                                          |
| BR-X-05          | Dùng nước ao tưới rau: ao vừa xử lý hóa chất/thuốc → cảnh báo, gợi ý chờ hết thời gian ngưng.                                                                                                                                                                                 |
| BR-X-06          | Đàn nghi bệnh lây sang người → cảnh báo sức khỏe cả nhà; trẻ nhỏ, người già hạn chế tiếp xúc chuồng.                                                                                                                                                                          |
| BR-X-07          | Trung tâm an toàn thực phẩm gộp hiển thị: cây đang cách ly · đàn đang ngưng thuốc (thịt/trứng/sữa) · ao đang ngưng thuốc · ngày an toàn gần nhất của từng loại.                                                                                                               |

### 8.4 Hội thoại thu thập dữ liệu & nhập liệu tối thiểu (`BR-CV-*`) `[Chuẩn hóa mới]`

> Toàn bộ nhóm `BR-CV-*` là bổ sung v0.3. Đây là quy tắc nghiệp vụ cho luồng hội thoại 7.11; ngưỡng tin cậy, thuật toán hỏi, mô hình dữ liệu kiểm toán và triển khai kỹ thuật xem `docs/ke-hoach-ky-thuat.md` §1–§3.

| Mã       | Quy tắc                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-CV-01 | **0 trường gõ tay bắt buộc:** mọi luồng tạo–sửa dữ liệu chính (trang trại, khu vực, đơn vị sản xuất, nhật ký, nhắc việc, thu hoạch, hồ sơ hộ; chi phí/kho R2) có đường nhập ưu tiên giọng nói + chạm chip + ảnh + GPS; người dùng không phải gõ chữ để hoàn tất luồng cơ bản. Biểu mẫu nhập tay là fallback luôn khả dụng, nhưng không bắt buộc.                                                                                                                                                                                                                                                            |
| BR-CV-02 | **Một câu hỏi mỗi lượt:** AI chỉ hỏi một thông tin mỗi lượt, câu hỏi ngắn (mục tiêu ≤ 15 từ), trả lời được bằng chip/chạm/giọng nói/ảnh/số bước; không hỏi dồn 2 câu trong một bong bóng; không hỏi lại thông tin đã trả lời hoặc đã xác nhận, trừ khi người dùng sửa hoặc cần xác nhận an toàn.                                                                                                                                                                                                                                                                                                            |
| BR-CV-03 | **Ngữ cảnh trước, luôn ghi nguồn:** lấy ngữ cảnh hợp lệ từ hộ/trang trại/khu vực/vị trí/ngày/đơn vị vùng/màn hình/đối tượng đang chọn/quy trình mẫu đã duyệt. Giá trị lấy từ ngữ cảnh hoặc mặc định phải hiển thị trong thẻ xác nhận, ghi nguồn và sửa được. **Không** mặc định/suy đoán thông tin an toàn (tên thuốc/hoạt chất, liều, phạm vi, thời điểm dùng, số con, trọng lượng, thể tích ao) nếu không có bằng chứng trong câu hoặc dữ liệu người dùng cung cấp.                                                                                                                                       |
| BR-CV-04 | **Không đoán khi mơ hồ:** tên loài/cây/con, giống, vật tư, đơn vị vùng, ngày tương đối, địa danh hoặc thực thể trùng tên phải đi qua danh mục/từ điển chuẩn hóa; nếu còn nhiều ứng viên hoặc độ tin cậy dưới ngưỡng → hỏi lại bằng tối đa 3–4 chip ứng viên hoặc đề nghị chụp ảnh/nghe lại; không tự chọn phương án đầu. Từ chung (“rau cải”, “thuốc sâu”, “cây khác”) không được tự gán thành một loài/sản phẩm cụ thể.                                                                                                                                                                                    |
| BR-CV-05 | **“Không biết / Để sau” luôn có và được tôn trọng:** mọi câu hỏi thiếu đều có lựa chọn bỏ qua; thông tin tùy chọn ghi “không rõ/để sau” (nguồn: người dùng bỏ qua), không hỏi lại trong cùng phiên. Thông tin bắt buộc thiếu → chỉ lưu phần chắc chắn/bản nháp hoặc đánh dấu `?`; thông tin an toàn bắt buộc thiếu → **không kết luận An toàn** (BR-PHI-02, BR-DC-02), nhưng không chặn người dùng tiếp tục hỏi/ghi phần khác.                                                                                                                                                                              |
| BR-CV-06 | **Một thẻ xác nhận trước khi lưu:** trước khi lưu, hiển thị đúng những bản ghi sẽ tạo/sửa trong nhóm (trang trại, khu vực, cây/đàn/ao, nhật ký, nhắc việc, thu hoạch), giá trị suy từ ngữ cảnh/mặc định, ước tính (`~`), thông tin thiếu (`?`), lịch/nhắc sẽ sinh và cảnh báo nếu loài chưa có quy trình. Chỉ lưu sau khi người dùng bấm **\[Đúng, lưu\]** (hoặc nói đồng ý sau khi đã nghe/đọc thẻ xác nhận). Người dùng có thể **\[Sửa\]** từng thông tin bằng chip/giọng nói hoặc **\[Hủy\]**.                                                                                                           |
| BR-CV-07 | **Lưu đúng một lần & trọn gói:** sau xác nhận, bộ quy tắc nghiệp vụ kiểm tra dữ liệu, tham chiếu danh mục, quyền và ràng buộc nghiệp vụ rồi lưu tất cả bản ghi của một lần ghi thành một gói trọn vẹn; thử lại/mất mạng không tạo bản ghi trùng. Lỗi một phần → không lưu gì và báo lỗi sửa được. **AI không bao giờ tự ghi vào dữ liệu chính thức**, không tự sinh mã bản ghi, không được nâng mức an toàn.                                                                                                                                                                                                |
| BR-CV-08 | **Nhiều ý & sửa giữa luồng:** một câu chứa nhiều sự kiện/thực thể → tách thành nhiều mục cần lưu, xác nhận theo nhóm; người dùng sửa một thông tin (vd đổi loài) phải cập nhật/xóa các giá trị suy diễn phụ thuộc (giống gợi ý, lịch/nhắc chưa lưu) và chỉ hỏi lại thông tin bị ảnh hưởng. Nếu dữ liệu đã lưu rồi mới sửa → tạo bản điều chỉnh/phiên bản mới, không ghi đè lịch sử (P10).                                                                                                                                                                                                                   |
| BR-CV-09 | **Chống trùng & khớp thực thể:** trước khi tạo khu vực/cây/đàn/ao, so khớp tên + loài + vị trí + thời gian với dữ liệu hiện có; nếu trùng hoặc độ khớp cao → hỏi “thêm vào bản ghi hiện có hay tạo mới?”; không tự gộp hoặc tự tạo bản ghi trùng. Tên tự sinh từ loài + loại khu vực + số thứ tự phải hiển thị trong thẻ xác nhận và sửa được.                                                                                                                                                                                                                                                              |
| BR-CV-10 | **Tiếng Việt tự nhiên & đơn vị địa phương:** hiểu số bằng chữ/số (“một”, “hai mươi”, “nửa”, “rưỡi”, “hai chục”), ngày tương đối (“hôm nay”, “hôm qua”, “sáng nay”), đơn vị dân gian (sào/công/mẫu/bình/nắp/thìa) theo vùng và bảng quy đổi đã duyệt; không quy đổi đơn vị phụ thuộc vùng khi chưa biết vùng hoặc nhãn không quy định. Lưu giá trị gốc + đơn vị gốc + giá trị chuẩn hóa; giá trị ước lượng (“khoảng”, “vài”, “chừng”) lưu cờ ước tính và khoảng, phải xác nhận. Không nói giờ → chỉ ghi ngày (và tính an toàn theo BR-PHI-06); “1 luống” là số khu vực + loại khu vực, không phải diện tích. |
| BR-CV-11 | **Vật tư/thuốc là vùng không suy đoán:** câu nói liên quan phun/bón/dùng thuốc/tiêm/chất xử lý nước chỉ được ghi nhận sản phẩm khi khớp danh mục vật tư hoặc nhãn/ảnh được người dùng xác nhận; không biến “thuốc sâu”, “thuốc cầu trùng” thành hoạt chất cụ thể. Thiếu tên/liều/thời điểm → chuyển luồng đọc nhãn + kiểm tra trước hành động (4.1–4.8), không tự mở cửa sổ an toàn; thiếu thông tin thời gian cách ly/ngưng thuốc → không kết luận An toàn (BR-PHI-02, BR-LV-09).                                                                                                                          |
| BR-CV-12 | **Loài ngoài danh mục:** nếu tên loài/cây/con không khớp danh mục đã duyệt sau khi tra tên chuẩn + tên địa phương + biến thể giọng nói, cho phép lưu cây/đàn với trạng thái “chưa xác minh/chưa có quy trình” và tên người dùng nói để không mất dữ liệu; **không** tạo lịch/nhắc quy trình, không gợi ý/khuyến nghị thuốc, không dùng quy trình/cảnh báo của loài khác; thông báo rõ với người dùng và ghi nhận vào danh sách bổ sung tri thức. Chỉ bộ phận duyệt nội dung mới có thể chuyển loài chưa xác minh thành loài chuẩn.                                                                          |
| BR-CV-13 | **Quyền riêng tư âm thanh:** xin quyền micro rõ ràng, có chỉ báo đang thu âm và nút dừng; không lưu lâu bản ghi âm thô hơn mức cần thiết (chi tiết thời hạn tại tài liệu kỹ thuật), chỉ giữ bản chữ/thông tin đã trích xuất + nguồn/phiên bản để kiểm toán nếu cần; cho phép xóa; không dùng dữ liệu thoại để huấn luyện mô hình khi chưa có đồng ý; che/không ghi thông tin cá nhân không cần thiết vào nhật ký.                                                                                                                                                                                           |
| BR-CV-14 | **Offline & mạng yếu:** khi không có mạng, vẫn cho chọn chip/ghi nhật ký nhanh theo biểu mẫu tối giản hoặc ghi âm vào hàng đợi chờ mạng; **không tự lưu** từ bản ghi âm chưa được chuyển lời & xác nhận. Khi có mạng, đồng bộ chống trùng và xử lý xung đột theo thời điểm sự kiện + bản điều chỉnh; hiển thị rõ trạng thái “chờ mạng/chờ xử lý”.                                                                                                                                                                                                                                                           |
| BR-CV-15 | **Giới hạn hỏi & fallback:** mỗi loại việc có giới hạn số câu hỏi bổ sung `Q_max` (mặc định 2–4 câu cho lượt tạo cơ bản `[cần chốt]`); đạt giới hạn → hiện thẻ xác nhận với thông tin còn thiếu thay vì hỏi tiếp. Tối đa 2 lần không hiểu/lỗi nghe → chuyển sang chip + bàn phím + biểu mẫu, không lặp câu hỏi vô hạn; không hỏi khi đã có dữ liệu hợp lệ.                                                                                                                                                                                                                                                  |
| BR-CV-16 | **Minh bạch sau khi lưu & có lợi ích ngay:** sau khi lưu, hiển thị/đọc ngắn gọn bản ghi đã tạo (tên/mã), việc nhắc hoặc lịch phát sinh nếu có quy trình mẫu đã duyệt, và lối tiếp theo (“Xem lịch chăm sóc”, “Hỏi AI”). Cho phép “Hoàn tác” trong thời hạn cấu hình bằng bản điều chỉnh/hủy sự kiện, không xóa cứng lịch sử; nếu loài chưa có quy trình thì nói rõ là chưa tạo lịch.                                                                                                                                                                                                                        |
| BR-CV-17 | **Fallback tiếp cận:** mọi câu hỏi có chip chạm, có nút nghe đọc, hỗ trợ chữ lớn ×1,15, không bắt dùng mic; luồng gõ bàn phím/biểu mẫu đầy đủ vẫn truy cập được từ bất kỳ bước nào; kiểm thử với người gõ chậm/mắt kém và môi trường ồn.                                                                                                                                                                                                                                                                                                                                                                    |
| BR-CV-18 | **Kiểm toán & đo lường:** mỗi phiên lưu lịch sử các lượt hỏi đáp, bản nháp (nguồn và độ tin cậy từng thông tin), kết quả lưu và phiên bản quy tắc/mô hình đã dùng. Dữ liệu này dùng để tái dựng kết luận, đo chất lượng và điều tra lỗi; không dùng làm dữ liệu nghiệp vụ chính thức thay bảng đã lưu. Chi tiết kỹ thuật tại `docs/ke-hoach-ky-thuat.md` §1.2.                                                                                                                                                                                                                                              |
| BR-CV-19 | **Định tuyến câu hỏi tư vấn vs tạo dữ liệu:** câu vừa hỏi vừa chứa dữ liệu → trả lời phần tư vấn theo kho tri thức + bộ quy tắc nghiệp vụ trước, đồng thời mở bản nháp cho phần dữ liệu (xác nhận riêng); không trộn dữ liệu chưa xác nhận vào kết luận an toàn. Với hành động phun/bón/dùng thuốc/tiêm, luôn đi qua kiểm tra trước hành động trước khi ghi nhật ký/mở cửa sổ an toàn.                                                                                                                                                                                                                      |
| BR-CV-20 | **Khai báo bằng hội thoại trong onboarding:** dùng cùng luồng hội thoại → xác nhận → lưu; có thể tạo trang trại + khu vực + cây/đàn từ một câu nói; vị trí (Tỉnh/Xã hoặc GPS) hỏi tối đa 1 lần khi còn thiếu và **không tạo trang trại chính thức** khi thiếu vị trí (giữ bản nháp), nhưng không chặn “Dùng ngay”/hỏi AI; hồ sơ tối thiểu để cá nhân hóa vẫn là vị trí + 1 đơn vị sản xuất (BR-OB-03, BR-OB-06).                                                                                                                                                                                            |

---

## 9. Mô hình dữ liệu tổng quát

### 9.1 Nguyên tắc tổng quát hóa

Mô hình **tổng quát hóa ngay từ R1**, kể cả khi chăn nuôi/thủy sản mở dần ở R2/R3: không dựng bảng riêng `GARDEN`/`CROP_INSTANCE`/`PHI_WINDOW` rồi phải làm lại.

| Trồng trọt ban đầu | Tổng quát hóa                                                                    | Ghi chú                                                                                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GARDEN             | **FARM** (trang trại của hộ)                                                     | Tên hiển thị trong app là "Trang trại"; entity `FARM`                                                                                                                              |
| PLOT               | **SITE** (`type` = luống/chậu/giàn/nhà màng/rẫy; chuồng/lồng/khu thả; ao/bể/bồn) | Ao/bể có diện tích, độ sâu, thể tích, sục khí                                                                                                                                      |
| CROP\_INSTANCE     | **PRODUCTION\_UNIT** (`domain` = CROP / LIVESTOCK / AQUA)                        | Loài, giống, mục đích, ngày bắt đầu, số lượng ban đầu, giai đoạn, ngày tuổi/ngày nuôi                                                                                              |
| CARE\_LOG          | **EVENT\_LOG** với `event_type` mở rộng                                          | Thêm: chết/loại, nhập thêm, bán, giết mổ, cân mẫu, cho ăn, tiêm, đo nước, thay nước, thu trứng/sữa                                                                                 |
| PRODUCT            | **PRODUCT** `type` mở rộng                                                       | Thuốc BVTV, phân bón, thuốc thú y, vắc-xin, thức ăn chăn nuôi/thủy sản, hóa chất xử lý nước, men vi sinh, thuốc sát trùng                                                          |
| PRODUCT\_CROP\_REG | **PRODUCT\_TARGET\_REG**                                                         | Đối tượng = cây hoặc loài; liều + **đơn vị liều** (ml/bình, g/m², mg/kg, g/m³…); đường dùng; thời gian ngưng theo loại sản phẩm; chống chỉ định (đang đẻ, cho sữa); độc với cá/ong |
| PHI\_WINDOW        | **SAFETY\_WINDOW**                                                               | Thêm `output_type`: rau-quả / thịt / trứng / sữa / thủy sản; `scope`; `end_at`                                                                                                     |
| HARVEST            | **HARVEST**                                                                      | Thêm loại thu một lần (thịt, cá) / thu liên tục (trứng, sữa); mục đích sử dụng                                                                                                     |
| —                  | **ANIMAL** (tùy chọn)                                                            | Cá thể gia súc lớn                                                                                                                                                                 |
| —                  | **WATER\_READING**                                                               | Chỉ số nước theo thời điểm, nguồn (nhập tay/ảnh que test/cảm biến)                                                                                                                 |
| —                  | **HEALTH\_EVENT**                                                                | Sự kiện bệnh: triệu chứng, số con ảnh hưởng, nghi dịch, kết quả, ảnh                                                                                                               |
| —                  | **DISEASE\_ALERT**                                                               | Cảnh báo dịch theo khu vực                                                                                                                                                         |

### 9.2 Sơ đồ quan hệ khái niệm

```mermaid
erDiagram
    USER ||--o{ HOUSEHOLD_PROFILE : "thuộc"
    USER ||--o{ FARM : "sở hữu"
    HOUSEHOLD_PROFILE ||--o{ FARM : "quản lý"
    FARM ||--o{ SITE : "gồm"
    SITE ||--o{ PRODUCTION_UNIT : "chứa"
    SPECIES ||--o{ PRODUCTION_UNIT : "loài/giống"
    PRODUCTION_UNIT ||--o{ ANIMAL : "cá thể (tùy chọn)"
    PRODUCTION_UNIT ||--o{ EVENT_LOG : "nhật ký"
    PRODUCTION_UNIT ||--o{ DECISION_CHECK : "kiểm tra trước"
    PRODUCTION_UNIT ||--o{ SAFETY_WINDOW : "cửa sổ an toàn"
    PRODUCTION_UNIT ||--o{ HARVEST : "thu hoạch / xuất bán"
    PRODUCTION_UNIT ||--o{ HEALTH_EVENT : "bệnh"
    PRODUCTION_UNIT ||--o{ REMINDER : "nhắc việc"
    PRODUCTION_UNIT ||--o{ DIAGNOSIS : "chẩn đoán"
    SITE ||--o{ WATER_READING : "chỉ số nước"
    PRODUCT ||--o{ PRODUCT_TARGET_REG : "đăng ký đối tượng"
    PRODUCT ||--o{ EVENT_LOG : "vật tư dùng"
    PRODUCT ||--o{ INVENTORY_ITEM : "tồn kho"
    EVENT_LOG ||--o{ SAFETY_WINDOW : "phát sinh"
    PRODUCT_TARGET_REG ||--o{ SAFETY_WINDOW : "sinh / tham chiếu"
    HARVEST ||--o| TRACE_PROFILE : "hồ sơ nguồn gốc"
    CARE_TEMPLATE ||--o{ REMINDER : "sinh"
    CARE_TEMPLATE }o--|| SPECIES : "theo cây/con"
    REGION ||--o{ PROVINCE : "gom"
    PROVINCE ||--o{ COMMUNE : "gồm"
    COMMUNE ||--o{ FARM : "vị trí"
    KNOWLEDGE_ITEM }o--|| DATA_SOURCE : "nguồn"
    KNOWLEDGE_ITEM }o--o{ REGION : "phạm vi vùng"
    AI_ANSWER_LOG }o--o{ KNOWLEDGE_ITEM : "dùng"
    DECISION_CHECK }o--|| RULE_PACK : "phiên bản"
```

### 9.3 Thuộc tính chính của thực thể

**Khối sản xuất:**

| Thực thể                 | Thuộc tính chính                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `USER`                   | id, tên, SĐT (đã xác thực), vai trò hộ, cài đặt (chữ lớn, ngôn ngữ, đơn vị đo, thông báo), quyền riêng tư, trạng thái xóa                                                                                                                                                                                                           |
| `HOUSEHOLD_PROFILE`      | hộ id, thành viên, chế độ `chỉ trồng / chỉ nuôi / cả hai`, người cần chú ý (trẻ nhỏ, cao tuổi, bà bầu, bệnh nền nếu khai báo), mục tiêu sản xuất                                                                                                                                                                                    |
| `FARM`                   | id, chủ hộ, tên hiển thị, `commune_code`, `province_code`, `region_code` (có thể ghi đè ở xã), tọa độ làm tròn, loại hình (vườn/chuồng/ao kết hợp), diện tích (nếu có), mục tiêu, trạng thái                                                                                                                                        |
| `SITE`                   | id, farm\_id, `type` (luống/chậu/giàn/nhà màng/rẫy/chuồng/lồng/khu thả/ao/bể/bồn), tên, diện tích m², độ sâu nước TB, thể tích m³ (tính hoặc ghi đè), sục khí, nguồn nước, sức chứa                                                                                                                                                 |
| `SPECIES`                | id, tên chuẩn, domain (CROP/LIVESTOCK/AQUA), giống, nhóm (rau ăn lá/quả/gia cầm/cá…), nhu cầu chuẩn, đường tăng trưởng, giai đoạn/tuần nuôi                                                                                                                                                                                         |
| `PRODUCTION_UNIT`        | id, site\_id, species\_id, giống, mục đích (ăn/bán/trứng/thịt/giống), ngày bắt đầu, quy mô ban đầu (số cây/số con/khối lượng giống), diện tích/số gốc, giai đoạn hiện tại, ngày tuổi/ngày nuôi (tính), ngày thu hoạch/xuất bán dự kiến, trạng thái (đang nuôi/đã thu/hủy)                                                           |
| `ANIMAL`                 | id, production\_unit\_id, tên/tai số, ngày sinh, giới tính, trạng thái (tùy chọn)                                                                                                                                                                                                                                                   |
| `EVENT_LOG`              | id, unit\_id, site\_id, `event_type`, `occurred_at` (timestamp), `time_precision` (exact/period/day), người tạo, nguồn tạo (tự sinh/thủ công/giọng nói/hội thoại/từ nhắc), vật tư, liều thực tế + đơn vị, số lượng/số con/trọng lượng, ảnh, ghi chú, chi phí, cờ "thực hiện dù có cảnh báo", phiên bản/điều chỉnh của event\_id gốc |
| `DIAGNOSIS`              | id, unit\_id, nguồn ảnh, loại (cây/vật nuôi/cá), kết quả chính + xác suất, danh sách khả năng khác, triệu chứng đã hỏi, phiên bản mô hình, feedback người dùng, thời điểm                                                                                                                                                           |
| `HEALTH_EVENT`           | id, unit\_id, triệu chứng, số con bị ảnh hưởng, số chết 24h, nghi dịch, mức cảnh báo (đỏ/không), biện pháp, kết quả, liên kết diagnosis                                                                                                                                                                                             |
| `WATER_READING`          | id, site\_id, thời điểm, các chỉ số (pH, nhiệt độ, oxy, NH3, NO2, độ kiềm, độ trong), nguồn (tay/ảnh que/cảm biến), độ tin cậy, người nhập                                                                                                                                                                                          |
| `REMINDER`               | id, unit\_id, origin\_template, care\_template\_id, loại việc, tiêu đề, mô tả/lý do, thời gian dự kiến, lặp lại, trạng thái (chưa làm/đã làm/bỏ qua/đã dời), người phụ trách, kênh thông báo                                                                                                                                        |
| `CARE_TEMPLATE`          | id, species\_id, mục đích, vùng áp dụng, giai đoạn, danh sách mốc `offset_days` + công việc + nguồn, người duyệt, phiên bản, trạng thái                                                                                                                                                                                             |
| `INVENTORY_ITEM` (R2/R3) | id, farm\_id, product\_id, số lượng còn/tổng, đơn vị, hạn dùng, ngưỡng cảnh báo sắp hết/hết hạn, vị trí bảo quản                                                                                                                                                                                                                    |

**Khối vật tư, quyết định, an toàn, truy xuất:**

| Thực thể             | Thuộc tính chính                                                                                                                                                                                                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PRODUCT`            | id, tên thương mại, loại, hoạt chất + hàm lượng (và cơ sở w/w hay w/v), số đăng ký, nhóm độc, trạng thái trong danh mục (được phép/hạn chế/cấm), dạng/công thức, đóng gói, hạn dùng khuyến cáo, cảnh báo độc cá/ong, lưu ý bảo quản, nguồn dữ liệu, ngày cập nhật, phiên bản                                                              |
| `PRODUCT_TARGET_REG` | id, product\_id, đối tượng (cây/nhóm cây/loài), đối tượng phòng trừ/bệnh, giai đoạn, liều + đơn vị liều + cách dùng, thời gian cách ly/ngưng thuốc theo loại sản phẩm, khoảng cách tối thiểu giữa 2 lần, chống chỉ định (đang đẻ/cho sữa), nhãn nguồn                                                                                     |
| `DECISION_CHECK`     | id, unit\_id, loại hành động, input snapshot (đối tượng/giai đoạn, vật tư, liều, thời điểm, thời tiết, lịch sử, người cần chú ý, thể tích/số con/trọng lượng), kết quả A/B/C, danh sách mã lý do + hướng khắc phục, đề xuất thay thế, phiên bản rule pack, phiên bản KB, phiên bản tham số, thời điểm, người dùng                         |
| `RULE_PACK`          | id, lĩnh vực (`crop/livestock/aqua/cross`), phiên bản, ngưỡng tham chiếu, ngày hiệu lực, người duyệt                                                                                                                                                                                                                                      |
| `SAFETY_WINDOW`      | id, event\_log\_id nguồn, product\_id, target\_reg\_id, `output_type` (rau-quả/thịt/trứng/sữa/thủy sản), phạm vi (`scope_type`: cây/luống/vườn/đàn/ao/cả hệ aquaponics; `scope_id`), `start_at` (event\_at), `phi_days` (theo nhãn/CSDL), `end_at` (timestamp tính sẵn), trạng thái (đang/đã hết/hết hiệu lực do sửa), version, người tạo |
| `HARVEST`            | id, unit\_id, loại thu (một lần/liên tục), ngày giờ, sản lượng + đơn vị, ảnh, chất lượng, mục đích (gia đình/bán/biếu), kết quả kiểm tra trước thu hoạch, người ghi, offline\_id                                                                                                                                                          |
| `TRACE_PROFILE`      | id, harvest\_id, snapshot dữ liệu lô, trường công khai/ẩn, mã QR, phiên bản, ngày tạo                                                                                                                                                                                                                                                     |
| `DISEASE_ALERT`      | id, loài, đơn vị hành chính (tỉnh/xã), nội dung, nguồn, ngày hiệu lực, người duyệt (nếu tự tổng hợp)                                                                                                                                                                                                                                      |

**Khối tri thức, vùng, vận hành:**

| Thực thể                        | Thuộc tính chính                                                                                                                                                                                                       |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `REGION`                        | mã, tên, mô tả khí hậu, mùa vụ đặc trưng, đơn vị đo mặc định                                                                                                                                                           |
| `PROVINCE`, `COMMUNE`           | mã hành chính, tên, vùng (xã có thể ghi đè vùng), tọa độ trung tâm (tùy chọn)                                                                                                                                          |
| `KNOWLEDGE_ITEM`                | id, đối tượng (cây/con), chủ đề, giai đoạn, phạm vi vùng (xã/tỉnh/vùng/toàn quốc), nội dung (có cấu trúc + văn bản), nguồn, ngày hiệu lực, ngày rà soát tiếp theo, trạng thái, người duyệt, phiên bản                  |
| `DATA_SOURCE`                   | tên nguồn, loại (cơ quan nhà nước, viện, nhà sản xuất, chuyên gia nội bộ), hợp đồng/giấy phép dùng dữ liệu, ngày cập nhật                                                                                              |
| `LOCAL_NAME`                    | đối tượng (loài/vật tư/địa danh/sâu bệnh), tên chuẩn, tên địa phương + biến thể giọng nói/chính tả (`aliases`), vùng, `is_generic` (từ chung như “rau cải” → trả danh sách ứng viên thay vì gán cứng), độ ưu tiên vùng |
| `UNIT_CONVERSION`               | đơn vị (sào, công, mẫu, bình, nắp, thìa…), vùng hoặc nhà sản xuất, giá trị quy đổi chuẩn, nguồn                                                                                                                        |
| `REGION_COVERAGE`               | vùng × nhóm tính năng → mức phủ dữ liệu, bật/tắt, ghi chú                                                                                                                                                              |
| `AI_ANSWER_LOG`                 | câu hỏi, vùng, các `KNOWLEDGE_ITEM` đã dùng (mã + phiên bản), loại trả lời (a/b/c), phản hồi người dùng, phiên bản mô hình                                                                                             |
| `UNANSWERED_QUESTION`           | chủ đề, đối tượng, vùng, số lần hỏi, trạng thái xử lý, người phụ trách bổ sung dữ liệu                                                                                                                                 |
| `EXTENSION_CONTACT`             | khuyến nông/thú y/đại lý, xã/tỉnh, số điện thoại, giờ làm việc, loại hỗ trợ                                                                                                                                            |
| `CHAT_SESSION` / `CHAT_MESSAGE` | phiên hội thoại, đối tượng gắn kèm (nếu có), câu hỏi/trả lời, ảnh, nguồn, trạng thái xử lý                                                                                                                             |

### 9.4 Bản nháp hội thoại, nguồn dữ liệu & kiểm toán (mức nghiệp vụ)

- Hội thoại tạo **bản nháp** gồm nhiều bản ghi sẽ lưu cùng lúc (trang trại, khu vực, cây/đàn/ao, nhật ký, nhắc việc, thu hoạch). Mỗi thông tin trong bản nháp ghi rõ **nguồn** (người dùng nói/chọn/ảnh/ngữ cảnh/mặc định) và **trạng thái** (tự điền, đã xác nhận, ước tính, không rõ, để sau).
- Chỉ sau khi người dùng xác nhận thẻ tóm tắt và bộ quy tắc nghiệp vụ kiểm tra, dữ liệu mới được lưu chính thức. Bản nháp chưa xác nhận không được dùng cho cảnh báo an toàn, báo cáo hay hồ sơ QR.
- Mỗi phiên lưu vết lượt hỏi đáp, bản nháp, nguồn từng thông tin, kết quả lưu và phiên bản quy tắc/mô hình để kiểm toán, đo chất lượng và điều tra lỗi; lịch sử kiểm toán không thay thế dữ liệu chính thức.
- Không tự bịa giá trị; thông tin “không rõ/để sau” được ghi nhận rõ. Dữ liệu chính thức vẫn là Trang trại/Khu vực/Cây-đàn-ao/Nhật ký/Lịch/Thu hoạch.
- Chi tiết mô hình dữ liệu kỹ thuật, bảng kiểm toán, nguồn từng trường, vòng đời phiên/TTL và tích hợp hệ thống: xem `docs/ke-hoach-ky-thuat.md` §1.

---

## 10. Toán: công thức, quy tắc tính & ví dụ

> **Nguyên tắc chung:** mọi phép tính nội bộ dùng đơn vị chuẩn (`m²`, `m³`, `L`, `kg`, `g`, `°C`, giây/thời điểm ISO, VND), kiểu số thập phân chính xác (Decimal), chỉ làm tròn khi hiển thị. Mọi tham số ngưỡng nằm trong **bộ tham số có phiên bản**; `DECISION_CHECK` lưu input snapshot + phiên bản tham số + phiên bản rule pack. Khi thiếu dữ liệu, xử lý theo hướng thận trọng (BR-PHI-02, BR-DC-02). Các công thức dưới đây là **chuẩn hóa đề xuất**, giá trị mock chỉ dùng làm ví dụ kiểm chứng.

### 10.1 Quy ước thời gian, đơn vị & hiển thị

**Thời gian:**

- Múi giờ hiển thị và tính toán nghiệp vụ: `Asia/Ho_Chi_Minh` (UTC+7). Lưu DB dạng UTC/timestamp, hiển thị giờ địa phương.
- Một "ngày" trong công thức an toàn = **24 giờ thực** (`86.400 giây`), không phải ngày lịch.
- `event_at`: thời điểm bắt đầu ghi nhận hành động (phun, bón, dùng thuốc, cho ăn). Nếu ghi liệu trình nhiều ngày, dùng **thời điểm liều cuối cùng**.
- Nếu người dùng chỉ nhập ngày mà không có giờ: mặc định `event_at = 23:59:59` ngày đó (bảo thủ) `[Chuẩn hóa mới]`; UI nên khuyến khích nhập giờ, ghi chú rõ khi đang dùng giả định cuối ngày.
- Ngày tuổi/ngày nuôi: `age_days = floor((hôm_nay − ngày_sinh/ngày_nở/ngày_nhập_quy_đổi) / 1 ngày)`; ngày bắt đầu = ngày 0. Với con giống chỉ biết ngày tuổi khi nhập: `ngày_sinh_ước = ngày_nhập − age_at_arrival`, lưu cờ "ước tính".
- Lịch âm: chỉ dùng để hiển thị và đối chiếu thời vụ/gợi ý; **mọi phép tính ngày/lịch đều trên dương lịch**.

**Đơn vị chuẩn & quy đổi:**

| Đại lượng     | Đơn vị chuẩn nội bộ         | Quy đổi / hiển thị địa phương                                                                                                                                |
| ------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Diện tích     | m²                          | 1 sào Bắc Bộ = **360 m²**; 1 sào Trung Bộ = **500 m²**; 1 công Nam Bộ thường = **1.000 m²** (cấu hình theo vùng); 1 mẫu = 10 sào theo vùng; 1 ha = 10.000 m² |
| Thể tích nước | L (trong DB có thể lưu m³)  | 1 m³ = 1.000 L; 1 bình phun chuẩn = **16 L** (mock, cấu hình được); 1 nắp/thìa = chỉ dùng khi nhãn quy định rõ (mock AbaGreen: 1 nắp = 10 ml)                |
| Khối lượng    | kg (nội bộ), g cho liều nhỏ | 1 kg = 1.000 g; 1 tấn = 1.000 kg                                                                                                                             |
| Nồng độ       | mg/L hoặc g/m³              | **1 ppm ≈ 1 mg/L = 1 g/m³** (dung dịch nước); 1% w/v = 10 g/L; 1% v/v = 10 ml/L; phải đọc đúng cơ sở w/w hay w/v trên nhãn                                   |
| Thời gian     | giây (timestamp)            | Hiển thị `ngày giờ`, `dd/mm/yyyy`; đếm ngược theo mục 10.3                                                                                                   |
| Tiền          | VND (số nguyên)             | Hiển thị `đ`, `nghìn đồng`, `tr.triệu` theo mock                                                                                                             |

Công thức đổi đơn vị diện tích:

```
A_m2 = A_local × k_local

Ví dụ: 2 sào Bắc Bộ = 2 × 360 = 720 m²
       300 m² = 300 / 360 ≈ 0,83 sào Bắc Bộ
```

> `UNIT_CONVERSION` lưu giá trị theo vùng và (nếu nhãn quy định) theo nhà sản xuất. Không tự suy đoán "nắp/thìa" bằng mililít nếu nhãn không ghi; nếu người dùng dùng nắp/thìa nhà, hiển thị kèm ước lượng đã xác nhận hoặc bắt nhập ml.

### 10.2 Toán liều lượng, pha chế & tính theo đối tượng

Ký hiệu dùng chung:

- `A`: diện tích xử lý (m²); `V`: thể tích nước (L hoặc m³ tùy công thức, ghi rõ đơn vị).
- `d`: liều chuẩn trên nhãn/CSDL (ml/bình, ml/L, g/m², g/gốc, mg/kg, g/m³…).
- `C_p` hoặc `f_ai`: nồng độ/hàm lượng hoạt chất của sản phẩm (ví dụ Abamectin 3,6% w/v = 36 g/L; Toltrazuril 25 mg/ml = 25 g/L).
- `m_prod`: khối lượng/thể tích sản phẩm thương mại; `m_ai`: khối lượng hoạt chất.
- `N`: số con/cây/gốc; `W̄`: trọng lượng trung bình/con (kg); `B`: sinh khối (kg).
- `V_tank = 16 L` (default), `n_tank` số bình.

#### 10.2.1 Phun lá / pha bình

```
Trường hợp nhãn ghi liều theo bình:
  n_tank = ceil(V_nước_cần / V_tank)          (hoặc ceil(A / A_bình) nếu nhãn ghi diện tích/bình)
  m_prod_tổng = n_tank × d_bình
  V_nước_tổng = n_tank × V_tank
  m_prod_bình_cuối = V_nước_còn_lại × d_per_L   (nếu phải chia lẻ bình)

Trường hợp nhãn ghi nồng độ pha:
  m_prod = d_per_L × V_nước_tổng
  V_nước_tổng = A × R_nước                       (R_nước: L/m² hoặc L/ha theo nhãn/khuyến cáo, cấu hình)

Trường hợp nhãn ghi liều hoạt chất trên diện tích (ví dụ g a.i./ha):
  m_ai = d_ai × A / 10.000                       (nếu d_ai là g/ha, A là m²)
  m_prod = m_ai / f_ai                           (f_ai: tỷ lệ hoạt chất trong sản phẩm; nếu nhãn dùng g/L thì m_ai / C_p)
```

**Ví dụ mock:** AbaGreen 3.6EC (Abamectin 3,6% = 36 g/L), liều **10 ml / bình 16 lít**, nhật ký ghi 2 bình:

```
V_nước = 2 × 16 = 32 L
m_prod = 2 × 10 = 20 ml
m_ai = 20 ml × (36 g / 1.000 ml) = 0,72 g Abamectin
```

**Kiểm tra liều (màn 4.5):** chuẩn hóa liều người dùng nhập và liều nhãn về cùng đơn vị rồi so sánh:

```
d_min ≤ d_nhập ≤ d_max  → đạt (không kích hoạt cảnh báo liều)
d_nhập > d_max          → C (vượt liều tối đa; nguy cơ tồn dư/hại cây)
d_nhập < d_min          → B (dưới khuyến cáo; có thể không hiệu quả)
không chuẩn hóa được đơn vị / thiếu liều → xử lý như thiếu dữ liệu (tối đa B; với kiểm tra an toàn không kết luận A)
```

#### 10.2.2 Bón phân (gốc / m²) & dinh dưỡng

```
M_prod_tổng = d_g_m2 × A                    (bón theo diện tích)
M_prod_tổng = d_g_gốc × N_gốc               (bón theo gốc)
M_X = M_prod_tổng × p_X / 100               (khối lượng chất dinh dưỡng X: N, P, K… công bố trên nhãn)
```

**Ví dụ mock:**

- NPK 16-16-8+TE, liều rau ăn lá 15 g/m² (mock "1 nắm nhỏ 15 g"): mỗi m² cung cấp `N = 2,4 g`, `P = 2,4 g`, `K = 1,2 g`.
- Cà chua 24 gốc, liều 20–30 g/gốc → tổng `480–720 g`; nếu chọn 20 g/gốc: `24 × 20 = 480 g`. Mock 5.3 hiển thị đúng `20 g/gốc × 24 gốc`, dải khuyến cáo `20–30 g/gốc`.
- Phân hữu cơ vi sinh 1 kg/m² (mock hồ sơ lô cải ngọt) → 1 kg cho mỗi m².

#### 10.2.3 Thuốc uống/trộn thức ăn cho đàn

```
Tổng sinh khối đàn: W_total(kg) = N × W̄
Nếu nhãn ghi mg hoạt chất/kg thể trọng:
  m_ai(g) = W_total × d_mg_per_kg / 1.000
  m_prod  = m_ai / f_ai                        (f_ai: g hoạt chất / g hoặc ml sản phẩm)

Nếu nhãn ghi nồng độ pha nước uống d_per_L (ml/L):
  V_nước_ngày = N_điều_trị × q_nước(loài, tuổi, nhiệt độ)   (L/con/ngày)
  m_prod_ngày = d_per_L × V_nước_ngày
  m_prod_khoá  = m_prod_ngày × số_ngày_điều_trị

Nếu nhãn ghi liều theo thức ăn d_per_kg_feed:
  m_prod_ngày = q_feed_ngày × N_điều_trị × d_per_kg_feed
```

- **Tách nhóm điều trị:** `N_điều_trị = N_đàn − N_loại_trừ` (ví dụ tách 12 mái đẻ khỏi 30 gà thịt). Nước uống cho nhóm điều trị tính theo đúng số con trong nhóm, không lẫn máng với nhóm đã tách.
- Lượng nước uống `q_nước` lấy từ bảng theo loài × tuổi × nhiệt độ trong KB; nếu chỉ ước tính, ghi rõ "ước tính" và khuyến nghị theo dõi lượng uống thực tế.
- **Ví dụ mock ToltraVet 2.5%:** nhãn `1 ml/1 lít nước`, 2 ngày; 30 gà thịt uống ~6 L/ngày → `6 ml/ngày × 2 ngày = 12 ml`; 12 mái đẻ tách riêng, không dùng chung máng. Nếu dùng đường mg/kg: Toltrazuril 25 mg/ml, cần đổi theo đúng hướng dẫn nhãn, kiểm tra lại đơn vị trước khi kết luận.

#### 10.2.4 Thủy sản (thể tích, diện tích bề mặt, nồng độ)

```
V_ao(m³) = A(m²) × h_TB(m)                    (1 m³ = 1.000 L)
m_ai(g)   = d(mg/L) × V_ao(m³)                vì 1 mg/L = 1 g/m³
m_prod    = m_ai / f_ai
Nếu nhãn ghi liều theo diện tích bề mặt (ví dụ vôi bột 2 kg/100 m²):
  m_prod = d_area × A
C_final(mg/L) = m_ai(g) / V_ao(m³)            (kiểm tra lại nếu dùng hỗn hợp nhiều sản phẩm: cộng m_ai tổng)
```

**Ví dụ mock ao cá sau nhà:**

- `A = 300 m²`, `h = 1,4 m` → `V = 420 m³ = 420.000 L`. Nâng mực nước lên 1,5 m → `V = 450 m³`, tăng `30 m³` (~7,1%).
- Vôi bột liều 2 kg/100 m² → `2/100 × 300 = 6 kg` (khớp mock "té 6 kg vôi bột").
- Mật độ hiện tại: `600 + 40 = 640 con / 300 m² ≈ 2,13 con/m²` (rô phi 2,0 con/m²; trắm 0,13 con/m²).
- Thay 1/3 nước ao khi `V = 420 m³`: `140 m³` (420.000 L /3).
- Tắm nước muối 2–3% trong 5 phút: `2–3% = 20–30 g NaCl/L`; ví dụ 10 L nước cần `200–300 g muối`.

### 10.3 Cửa sổ an toàn, đếm ngược & kiểm tra trước thu hoạch

#### 10.3.1 Công thức cửa sổ an toàn

Với mỗi lần dùng vật tư có thời gian cách ly/ngưng thuốc:

```
end_i(o) = event_at_i + W_i(o) × 24 giờ

W_i(o): số ngày cách ly/ngưng thuốc của sản phẩm i cho đối tượng và loại sản phẩm o
        o ∈ {rau_quả, thịt, trứng, sữa, thủy_sản}
        Lấy theo thứ tự: loài/cây chính xác → nhóm cây/loài → giá trị dài nhất trên nhãn → thiếu (NULL)

safe_at(unit, o) = max { end_i(o) : event_i thuộc phạm vi unit và loại sản phẩm o }
```

- Nếu có bất kỳ `event_i` trong phạm vi có `W_i(o) = NULL` (không xác định) → `safe_at = ∞` (chưa thể kết luận an toàn), trừ khi sản phẩm/sự kiện được xác nhận không áp dụng cho loại sản phẩm đó (ví dụ chế phẩm sinh học/thức ăn có ghi rõ "không cần cách ly" trong CSDL), khi đó `W_i(o) = 0` có kiểm chứng.
- Phạm vi `scope`: một cây / một luống / cả vườn / một đàn / một ao / cả hệ aquaponics. Sự kiện phun cả vườn áp dụng cho mọi đơn vị trong vườn; sự kiện phun một luống chỉ áp dụng cho luống đó.
- Nhiều lần dùng → lấy `max` (ngày kết thúc muộn nhất), không cộng dồn số ngày.
- **Aquaponics:** `safe_at(rau, rau_quả) = max(safe_at từ thuốc BVTV trên rau, safe_at từ thuốc/hóa chất dùng cho cá trong hệ)` (mặc định thận trọng, BR-AQ-10); ngưng thuốc thủy sản áp dụng cả lứa trong ao/bể (BR-AQ-07).
- **Trứng/sữa liên tục:** mỗi lần thu trứng/sữa trong khoảng `[start, end)` của cửa sổ ngưng thuốc bị gắn cờ "Không nên dùng"; nếu nhãn cấm dùng trên vật nuôi đang đẻ/cho sữa → cờ cứng, không cần chờ hết mới dùng được.
- **Sửa nhật ký:** tạo bản ghi điều chỉnh → tính lại toàn bộ `safe_at` từ lịch sử đã sửa; lưu snapshot kết quả cũ/mới.

**Ví dụ kiểm chứng từ mock:**

| Tình huống                                                           | Phép tính                                 | Kết quả                                                                                                |
| -------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Dưa leo — Emaben 2.0EC, cách ly 6 ngày, phun 12/12 17:30             | `12/12 17:30 + 6 × 24h`                   | An toàn từ **18/12 17:30** (mock 6.1/6.2 khớp)                                                         |
| Thời điểm 15/12 07:30 so với mốc trên                                | Thời gian còn = 18/12 17:30 − 15/12 07:30 | Còn **3 ngày 10 giờ**; đã qua 2 ngày 14 giờ → hiển thị "2/6 ngày" (khớp mock 6.2)                      |
| Bắp cải — AbaGreen cách ly 7 ngày, phun 15/12 07:30                  | `15/12 07:30 + 7 × 24h`                   | An toàn từ **22/12 07:30** (mock 4.7A/1 khớp ngày 22/12; mock 3.5 ghi 23/12 là lệch 1 ngày — xem 12.4) |
| Gà thịt — ToltraVet ngưng 14 ngày, liều cuối 16/12 17:00             | `16/12 17:00 + 14 × 24h`                  | An toàn từ **30/12 17:00** (mock 8.2/8.3 ghi 31/12/16 ngày là lệch 1 ngày — xem 12.4)                  |
| Lợn thịt — Ivermectin 20/11, ngưng 28 ngày                           | `20/11 + 28 × 24h`                        | An toàn từ **18/12** (mock khớp "còn 3 ngày" vào 15/12)                                                |
| Kiểm tra kế hoạch thu hoạch dưa leo 18/12 sau phun 15/12, PHI 7 ngày | Khoảng cách kế hoạch = 3 ngày < 7 ngày    | **C — Không nên phun**; hoặc nếu phun thì không được thu 18/12 (mock 4.7C)                             |
| Nhiều lần phun khác nhau (vụ cải ngọt)                               | `max(30/11 + 7d; các lần trước)`          | Lấy mốc muộn nhất; các lần trước đã hết hạn không còn áp dụng                                          |

#### 10.3.2 Đếm ngược & màu trạng thái

```
remaining = max(0, safe_at − now)
days_display  = floor(remaining / 86.400)
hours_display = floor((remaining mod 86.400) / 3.600)
progress = clamp((now − start_at) / (end_at − start_at), 0, 1)    (0..1)

Nếu remaining > 0:
   hiển thị "còn {days_display} ngày {hours_display} giờ"; nếu days_display = 0 → hiển thị giờ
   badge ngắn: "còn {days_display} ngày" nếu days_display ≥ 1, ngược lại "còn {hours_display} giờ"
Nếu remaining = 0: "Đã an toàn / Đã hết cách ly"
Màu vòng: progress < 0,5 → đỏ; 0,5 ≤ progress < 1 → vàng; progress ≥ 1 → xanh
```

- Vòng chạy hiệu ứng 600 ms khi mở (mock DS); khi offline vẫn tính từ timestamp đã đồng bộ đồng hồ thiết bị + lệch giờ server nếu có.
- Thông báo "hết cách ly" chỉ gửi tại `now ≥ safe_at` hoặc khung giờ gom thông báo sau `safe_at`; không gửi trước (mock 1 đang gửi 07:00 trong khi nếu phun 15/12 07:30 thì chưa đủ 7 ngày — xem 12.4).

#### 10.3.3 Độ đầy đủ dữ liệu & nhóm nhạy cảm

**Mức đầy đủ dữ liệu (`K`, %):**

```
K = 100 × (Σ_{j=1..m} w_j × x_j) / (Σ_{j=1..m} w_j)

x_j = 1 nếu trường bắt buộc j có dữ liệu hợp lệ, 0 nếu thiếu/không rõ
w_j = trọng số trường (cấu hình theo loại kiểm tra)
```

- Tập trường bắt buộc mẫu cho kiểm tra trước thu hoạch rau (cửa sổ lịch sử 30 ngày, `[cần chốt]`): loại cây + ngày gieo/trồng; tất cả lần phun trong 30 ngày (sản phẩm/hoạt chất, ngày + giờ, liều, phạm vi); lần bón phân gần nhất; bệnh/nhật ký xử lý khác; nguồn gốc vật tư (trong danh mục/không rõ). Tổng trọng số chuẩn hóa 100.
- Ngưỡng đề xuất `[cần chốt]`: `K ≥ 90%` đủ tin cậy để xét A; `70% ≤ K < 90%` tối đa B ("Cần chú ý"); `K < 70%` không kết luận An toàn. Luôn hiển thị `K` cho người dùng (mock "Nhật ký vụ này đầy đủ 80%").
- Vật tư không rõ nguồn/không có CSDL → coi như trường không hợp lệ x_j = 0; hoạt chất cấm trong lịch sử vụ → cứng C bất kể K.

**Cộng dồn & nhóm nhạy cảm (`[chuẩn hóa mới]`, BR-HV-06):**

- Đếm số đợt/hoạt chất khác nhau trong cửa sổ cộng dồn `w_acc` (ví dụ 14 ngày `[cần chốt]`): `n_active_recent`.
- Nếu `n_active_recent ≥ 2` hoặc có dấu hiệu cộng dồn khác và hộ có nhóm nhạy cảm, khuyến cáo chờ thêm `B_vuln` ngày (ví dụ 2 ngày `[cần chốt]`): `safe_at_vuln = safe_at + B_vuln × 24h`. Hiển thị riêng "Người lớn dùng từ [safe_at]; trẻ nhỏ/nhóm nhạy cảm từ [safe_at_vuln]" và xếp mức **Cần chú ý** cho tới `safe_at_vuln`.
- Nếu không có cộng dồn và nhật ký đủ, dùng chung `safe_at` cho cả nhà (mock Bắp cải 22/12 an toàn cho trẻ nhỏ; Rau muống có 2 loại cách nhau 3 ngày + trẻ nhỏ → người lớn 15/12, bé 17/12).

#### 10.3.4 Logic ba mức cho kiểm tra trước hành động & trước thu hoạch

```
Kiểm tra trước hành động (DECISION_CHECK):
  H = tập điều kiện cứng (C) kích hoạt
  S = tập điều kiện mềm (B) kích hoạt
  U = thiếu dữ liệu quan trọng (tối đa B; hoặc C nếu thiếu dữ liệu mà hành động không thể đánh giá an toàn)
  Kết luận = C nếu H ≠ ∅
             B nếu H = ∅ và (S ≠ ∅ hoặc U ≠ ∅)
             A nếu H = ∅, S = ∅, U = ∅

Kiểm tra trước thu hoạch / xuất bán (HarvestCheck):
  C (Chưa nên)   nếu: now < safe_at(unit, o)
                        hoặc có hoạt chất cấm trong chu kỳ
                        hoặc đàn đang bệnh/nghi dịch/đỏ hoặc con vật chết
                        hoặc sản phẩm trứng/sữa đang bị chống chỉ định
                        hoặc W_i(o) NULL (không thể kết luận an toàn)
  B (Cần chú ý)  nếu: không thuộc C và (K < K_full
                        hoặc now < safe_at_vuln cho nhóm nhạy cảm
                        hoặc có cộng dồn/dấu hiệu tồn dư/nhật ký không rõ
                        hoặc dữ liệu chỉ có ngày sát mốc
                        hoặc bón đạm gần thu rau ăn lá
                        hoặc đàn vừa khỏi bệnh / nước ao xấu gần thu cá)
  A (An toàn)    nếu không thuộc C, B và nhật ký đủ tin cậy
```

- **Bảng kết quả hiển thị:** Kiểm tra trước thu hoạch: `An toàn` / `Cần chú ý` / `Chưa nên thu hoạch`. Kiểm tra trước hành động: `Phù hợp` / `Cần cân nhắc` / `Không nên`. Kiểm tra thuốc thú y mock dùng "Dùng được, có điều kiện" cho mức B — quy về cùng enum `B`.
- Thứ tự ưu tiên lý do hiển thị: điều kiện cứng nghiêm trọng nhất (thuốc cấm, đang trong cách ly, nguy cơ cộng dồn) → điều kiện cứng khác → thiếu dữ liệu → điều kiện mềm → thông tin tham khảo; mỗi lý do có mã + hành động khắc phục cụ thể.
- **Không dùng điểm/trọng số để "trung bình" các mức cảnh báo.** Điểm sức khỏe/rủi ro (10.7) chỉ là chỉ số tóm tắt báo cáo, không thay thế logic cứng/mềm này.
- Ghi nhật ký khi kết quả C: được phép cho người dùng có chủ đích (ghi cờ "thực hiện dù có cảnh báo"), nhưng không bao giờ hạ cảnh báo và vẫn tính đủ cửa sổ an toàn; nếu vật tư cấm/không rõ PHI thì duy trì trạng thái không kết luận an toàn cho tới khi có dữ liệu.

### 10.4 Toán độ tin cậy chẩn đoán

Gọi `p1 ≥ p2 ≥ ...` là xác suất đã hiệu chỉnh của các khả năng (0–1), `Δ = p1 − p2` (nếu chỉ 1 khả năng, `Δ = p1`). Bộ ngưỡng đề xuất `[cần chốt]`: `T_high = 0,80`, `T_low = 0,50`, `Δ_min = 0,15`.

```
if p1 ≥ T_high and Δ ≥ Δ_min:
    mức Cao  → hiển thị kết quả chính + phác đồ IPM đầy đủ; hóa học phải qua kiểm tra trước hành động
elif p1 ≥ T_low:
    mức Trung bình → hiển thị top 2–3 khả năng + biện pháp an toàn; KHÔNG phác đồ hóa học
else:
    mức Thấp → "AI chưa chắc chắn" + khả năng + chuyên gia/danh bạ
```

**Đối chiếu mock:** bệnh mốc sương cà chua 92% (top khác 41%, 18% → Δ=51%) → Cao; sâu tơ bắp cải 94%, cầu trùng 86%, nấm thủy mi 81%, nhận diện cà chua 95% → Cao/Trung bình tùy `T_high`; màn "AI chưa chắc" 38%/33%/21% → `p1=0,38 < 0,50` → Thấp. Mock không công bố ngưỡng chính thức nên các giá trị trên là đề xuất để chốt.

**Cảnh báo đỏ chăn nuôi (ưu tiên trước độ tin cậy ảnh):**

```
morbidity_24h = số con có dấu hiệu / số con hiện có
mortality_24h = số con chết trong 24h / số con hiện có
Cảnh báo đỏ nếu mortality_24h > T_death(loài, tuổi, vùng)
             HOẶC triệu chứng thuộc danh sách bệnh nguy hiểm (cúm gia cầm, dịch tả lợn châu Phi, LMLM…)
```

`T_death` do chuyên gia thú y chốt theo loài/tuổi/vùng, lưu rule pack; mock 3/30 gà có dấu hiệu = tỷ lệ bệnh 10%, chưa có tử vong nên không tự động kích hoạt cảnh báo đỏ — kết quả "nghi cầu trùng 86%" kèm khuyến cáo gọi thú y nếu có gà chết/lan đàn. Khi cảnh báo đỏ: **không phác đồ điều trị**, chuyển luồng cách ly + báo thú y (BR-LV-04, BR-LV-12, BR-LV-13).

### 10.5 Toán chăn nuôi

```
Số con hiện có N(t):
  N(t) = N_0 + Σ nhập_thêm − Σ chết − Σ loại − Σ bán − Σ giết_mổ − Σ xuất_khác
  (mọi thay đổi là EVENT_LOG có occurred_at; không sửa trực tiếp N)

Tuổi: age_days = floor((now − ngày_sinh/quy_đổi) / 1 ngày)     (ngày 0 = ngày nở/nhập)

Trọng lượng TB mẫu: W̄ = (1/n) × Σ W_i
Tăng trọng tuyệt đối/ngày: ADG = (W_end − W_start) / Δt_ngày
Nội suy đường tăng trưởng chuẩn (khi chưa cân):
  W_est(t) = W_a + (W_b − W_a) × (t − t_a) / (t_b − t_a)         (các mốc tuần a,b trong template; ghi "ước tính")

Tổng sinh khối: W_total(kg) = N × W̄
Tồn kho thức ăn còn dùng được: D_stock = stock_on_hand / daily_usage     (làm tròn xuống ngày nguyên khi hiển thị)
Ví dụ mock: 25 kg cám gà / 3,2 kg/ngày = 7,8 → "đủ 7 ngày"; lợn 9 kg / 9 kg/ngày = 1 ngày.
Số ngày còn lại đến xuất bán dự kiến: D_market = ceil((W_target − W_hiện_tại) / ADG_gần_nhất)   (nếu W_target > W_hiện_tại)

FCR = tổng thức ăn đã dùng (kg) / tổng tăng trọng (kg)            (đối chiếu trên cùng lứa, cùng kỳ; mock lợn 2,8 kg cám/kg tăng)
Tỷ lệ sống = N_cuối_kỳ / N_đầu_kỳ × 100%
Tỷ lệ đẻ = số trứng thu/ngày ÷ số mái đẻ × 100%                   (mock 8/12 = 66,7%, thường hiển thị trứng/ngày)
Ngày tiêm phòng kế tiếp: due_date = ngày_bắt_đầu + offset_ngày (template) hoặc ngày_tiêm + interval (mũi nhắc, mock ~6 tháng)
```

- **Ví dụ tăng trọng lợn mock:** 59 kg → 68 kg trong 14 ngày (T7→T9) → `ADG = 9/14 = 0,643 kg/ngày ≈ 650 g/ngày` (khớp mock).
- **Ví dụ gà mock:** 0,7 kg (T10) → 1,6 kg (T15); mục tiêu Tết 1,8–2,0 kg → cần theo dõi ADG gần nhất và dự báo ngày đạt mục tiêu; nếu không đạt, cảnh báo điều chỉnh khẩu phần/thức ăn.
- **Liều thuốc & ngày ngưng thuốc:** dùng công thức 10.2.3 và 10.3; ví dụ ToltraVet 30 gà thịt × 0,2 L nước/con/ngày = 6 L/ngày; `1 ml/L × 6 L = 6 ml/ngày`; 2 ngày = `12 ml`; liều cuối 16/12 17:00 + 14 ngày = 30/12 17:00. Số mái đẻ tách riêng = 12, không đưa vào `N_điều_trị` và trứng không dùng trong thời gian cấm/chờ.
- **Cảnh báo dịch (R3):** `DISEASE_ALERT` theo xã/tỉnh + loài; phạm vi ảnh hưởng cấu hình bán kính/đơn vị hành chính; thông báo kèm việc cần làm.

### 10.6 Toán thủy sản

```
Thể tích: V(m³) = A × h_TB(m)             (khi mực nước thay đổi, cập nhật h → V; liều theo thể tích tính lại)
Mật độ thả: density = N_thả / A (con/m²)  hoặc / V (con/m³) tùy khuyến cáo của loài × hệ nuôi
Hao hụt đã ghi: H_logged = Σ(chết + loại bỏ + thu bớt trước kỳ)     (từ EVENT_LOG)
Số lượng còn lại ước tính (BR-AQ-06 chuẩn hóa):
  N_est = max(0, N_thả + N_nhập_thêm − H_logged − H_est)
  H_est = 0 nếu nhật ký hao hụt đầy đủ
  H_est = max(0, (N_thả + N_nhập_thêm) × (1 − s_chuẩn(t)) − H_logged)   nếu thiếu nhật ký hao hụt
  (s_chuẩn(t): tỷ lệ sống chuẩn theo loài/tuổi trong template; ghi rõ "ước tính")
Sinh khối ước tính:
  B_est(kg) = Σ_loài N_est_loài × W̄_loài (kg)
Lượng thức ăn gợi ý/ngày:
  F_day = B_est × r(cỡ, T) × f_T × f_water
  r: tỷ lệ cho ăn theo cỡ cá/loài (%, lấy KB); f_T: hệ số nhiệt độ (1 = bình thường, giảm khi lạnh/nóng); f_water: hệ số chất lượng nước (1 = tốt, giảm/0 khi xấu)
  Giảm/ngừng khi nước xấu, thời tiết xấu, cá bệnh (BR-AQ-05).
FCR_thủy_sản = tổng thức ăn / tổng khối lượng cá tăng
Tỷ lệ sống = N_thu / N_thả × 100%
Tỷ lệ thay nước mỗi lần: V_thay = p × V_ao (ví dụ 1/3) ; lượng vôi bột theo diện tích: A × d_area
```

**Ví dụ mock ao cá sau nhà:**

- `V = 300 × 1,4 = 420 m³`; nâng lên 1,5 m → `450 m³` (+7,1%).
- Sinh khối: `600 × 0,35 + 40 × 1,2 = 210 + 48 = 258 kg`.
- Ngày thường cho 3 kg cám → `3/258 = 1,16%` sinh khối/ngày. Ngày rét 17°C giảm còn 1,5 kg → `1,5/258 = 0,58%` (mock "giảm một nửa vì nước 17°C").
- Vôi bột 2 kg/100 m² → `6 kg` cho 300 m², nhắc lại sau 7 ngày; nếu xử lý theo thể tích thì phải dùng `d(mg/L) × V_ao(m³)` mới đúng đơn vị g/m³.
- Nếu nhãn hóa chất ghi 1 mg/L và dùng cho toàn ao 420 m³: `m_ai = 1 × 420 = 420 g` hoạt chất; nếu sản phẩm có hoạt chất 20% → `m_prod = 420 / 0,20 = 2.100 g = 2,1 kg` sản phẩm (ví dụ minh họa đơn vị, không phải khuyến cáo thực tế).
- Nhiệt độ nước thấp < 18°C (mock 17°C) và < 20°C khi thả giống là các ngưỡng cảnh báo `[cần chuyên gia chốt theo loài]`; nguy cơ thiếu oxy lấy từ dự báo thời tiết theo giờ + ngưỡng cấu hình, thông báo từ tối hôm trước (BR-AQ-09).

### 10.7 Toán điểm sức khỏe, rủi ro, thị trường, chi phí & KPI

**Điểm sức khỏe trang trại (0–100):**

```
S = Σ_{k ∈ D} w_k_eff × S_k,   với w_k_eff = w_k / Σ_{j ∈ D} w_j,  D = các thành phần có đủ dữ liệu
S_k ∈ [0, 100] nếu có dữ liệu; S_k = 100 − Σ_j penalty_{k,j} (chặn trong [0,100]) hoặc tỷ lệ tuân thủ
ΔS = S_kỳ_này − S_kỳ_trước        (mock +6 so với tháng 11)
```

- Ngưỡng hiển thị (mock DS): `< 50` đỏ; `50–74` vàng; `≥ 75` xanh ("Tốt").
- Trọng số đề xuất `[cần chốt]` khớp ví dụ mock 6 thành phần: phòng sâu bệnh 0,25 · tưới tiêu 0,20 · dinh dưỡng 0,15 · an toàn hóa chất 0,20 · sức khỏe vật nuôi 0,10 · môi trường ao 0,10. Kiểm chứng mock: `0,25×90 + 0,20×85 + 0,15×78 + 0,20×76 + 0,10×80 + 0,10×72 = 81,6 → 82` (mock hiển thị 82; trung bình cộng đơn giản là 80,2 nên UI phải ghi chú có trọng số, không ghi là trung bình).
- Nếu hộ chỉ trồng trọt (không có đàn/ao): chỉ tính các thành phần hiện có và chuẩn hóa lại trọng số; không hiển thị thành phần không có dữ liệu như điểm 0; nếu thiếu quá nhiều dữ liệu → hiển thị "Chưa đủ dữ liệu".
- Cách tính `S_k` cụ thể (penalty cho từng sự cố, độ đầy đủ nhật ký, số cảnh báo chưa xử lý, tuân thủ kiểm tra trước dùng…) cần chuyên gia nông học chốt `[cần chốt]`; không tự bịa trọng số phạt ngoài phạm vi tham số cấu hình.

**Rủi ro (5.6):** mỗi cảnh báo có mức `Cao = 3 · Trung bình = 2 · Thấp = 1`; báo cáo đếm số lượng theo mức và theo nhóm (Thời tiết, Sâu bệnh, Vật nuôi, Ao cá, Hóa chất/tồn dư, Dinh dưỡng đất); sắp xếp ưu tiên theo mức giảm dần, sau đó số đối tượng ảnh hưởng, sau đó thời gian cập nhật. Ví dụ mock: 3 Cao, 6 Trung bình, 2 Thấp. Các ngưỡng kích hoạt mẫu: độ ẩm ≥ 85% kéo dài ≥ 4 ngày; nước ao < 18°C (rô phi); rét đậm ≤ 11°C; sản phẩm hết hạn trong ≤ 30 ngày; cảnh báo `[cần chuyên gia chốt]`.

**Giá & thị trường:**

```
Biến động kỳ w: %Δ = (P_t − P_{t−w}) / P_{t−w} × 100%
Cảnh báo ngưỡng: bật khi P_t ≥ P_watch_high hoặc P_t ≤ P_watch_low
Ví dụ mock: cải ngọt 14.000 đ/kg, +8% so với 7 ngày trước → P_{t−7} ≈ 12.963 đ/kg (hoặc làm tròn 8% từ 13.000).
Giá trị tham khảo đã ghi nhãn "tổng hợp từ chợ đầu mối/đại lý, có thể chênh lệch".
```

**Chi phí, năng suất & sổ thu chi:**

```
Tổng chi phí C = Σ chi phí theo sự kiện/hóa đơn (phân bổ trực tiếp về đơn vị sản xuất; chi phí dùng chung phân bổ theo diện tích/số con hoặc tỷ lệ cấu hình)
Năng suất diện tích Y_A = sản lượng thu (kg) / diện tích (m²)
Đã thu R_thực = Σ(số lượng bán × giá bán) + giá trị phần gia đình dùng quy theo giá chợ (mock ghi rõ quy ước này)
Giá trị tồn ước tính = Σ(sinh khối/sản lượng dự kiến còn lại × giá hiện tại)   (mock: "Đàn, ao ước tính ~30,9 tr")
Lãi/lỗ ước tính = R_thực + Giá trị tồn ước tính − C
Chi phí/kg = C_phân_bổ / sản lượng (kg)
Giá hòa vốn/kg = C_phân_bổ / sản lượng (kg)
Tỷ trọng chi phí nhóm = chi nhóm / C × 100%   (mock: thức ăn 68%, phân bón 11%, thuốc BVTV 7%, thuốc thú y/vắc-xin 6%, giống 4%, nước/điện 4%, dụng cụ 1% — tổng 101% do làm tròn; nên dùng làm tròn phần dư hoặc hiển thị 1 chữ số thập phân)
```

- Mock chi phí vụ Đông 2026: `C = 4,70 tr`, đã thu `3,10 tr`, giá trị đàn/ao ước tính `~30,9 tr`; các con số này chỉ minh họa, không dùng làm định mức.
- Không hiển thị FCR/tỷ lệ đẻ ở màn đại chúng nông hộ; vẫn tính nền để hiển thị chi tiết khi người dùng mở rộng.

**KPI & chỉ số đo lường:**

```
Tỷ lệ trả lời được từ KB (độ phủ) = (# câu trả lời loại a + b) / (# câu hỏi) × 100%
Độ đầy đủ nhật ký bình quân = trung bình K (mục 10.3.3) theo đơn vị/kỳ
Tỷ lệ kiểm tra được ghi nhật ký = # lần xác nhận thực hiện sau kiểm tra / # lần kiểm tra × 100%
Tỷ lệ nhắc việc hoàn thành = # việc bấm "Đã làm" / # việc đến hạn × 100%
Retention D30 = # người dùng còn hoạt động ngày 30 / # người dùng mới × 100%
Tỷ lệ câu hỏi bằng giọng nói, tỷ lệ bật nghe đọc, tỷ lệ hoàn thành onboarding, thời gian từ ghi triệu chứng đến bấm gọi thú y...
```

### 10.8 Toán thời tiết, lịch & thời vụ

**Chọn khung giờ phun/bón hợp lệ:**

```
Cho kế hoạch tại thời điểm t_plan; cửa sổ xem xét [t_plan, t_plan + H], H = 24–48h (cấu hình theo hành động)
Các điều kiện theo KB/tham số:
  P_rain(t) ≤ p_max          (ví dụ ngưỡng theo loại thuốc/bón lá; mock 80% chiều nay là điều kiện không đạt)
  T_min ≤ T(t) ≤ T_max       (ví dụ mock 34°C lúc 12h vượt ngưỡng nắng gắt)
  Gió ≤ v_max                (ví dụ mock gió nhẹ 8 km/h đạt)
  Độ ẩm/loại cây/giai đoạn/PHI còn lại (nếu có) cũng phải thỏa Rule Engine
Tìm khung [t, t] hoặc [t, t+Δ] đầu tiên thỏa mọi điều kiện trong H:
  - Nếu khung hợp lệ sớm nhất khác t_plan và lệch đáng kể → kết luận B kèm đề xuất thời gian mới + lý do cụ thể (BR-DC-06)
  - Nếu không tìm được khung thay thế hoặc người dùng cố định t_plan → kết luận C
```

Ví dụ mock 4.7B: kế hoạch 12:00 hôm nay có `T=34°C` (vượt ngưỡng) và dự báo 16:00 mưa 80%; khung sáng mai 06:00 có `19°C`, mưa thấp → kết luận **B — Cần cân nhắc**, đề xuất "sáng mai 06:00" hoặc "vẫn phun hôm nay" nếu người dùng chủ đích chấp nhận rủi ro. Nếu kế hoạch 15/12 06:00 đã thỏa mọi điều kiện (mưa 24h tới thấp, gió nhẹ) → **A — Phù hợp**.

**Ngưỡng cảnh báo thời tiết/lịch mẫu (tham số `[cần chốt]`):**

- Mưa lớn theo xác suất và/hoặc lượng mưa dự báo; cảnh báo trước 24–48h; nội dung kèm việc nên làm (hoãn phun/bón, khơi rãnh thoát nước quanh ao).
- Rét đậm/rét hại theo nhiệt độ tối thấp và thời gian duy trì (mock đêm 18–20/12 thấp nhất 11°C → che nilon, lót trấu, bóng sưởi cho gà, nước ấm cho lợn, nâng mực nước ao).
- Nắng nóng/gió Tây khô nóng (miền Trung), nồm ẩm (miền Bắc), hạn mặn (ĐBSCL) — bộ cảnh báo theo vùng.
- Ngưng/cảnh báo thiếu oxy ao: tính từ dự báo nhiệt độ, áp suất, gió, mây/mưa, thời điểm ban đêm; **gửi thông báo trước nửa đêm hôm trước** (BR-AQ-09); mock "nước ao xuống 17°C, cá kém ăn → giảm một nửa, cho ăn lúc trưa".
- Độ ẩm kéo dài ≥ 85% trong nhiều ngày (mock 4 ngày) → cảnh báo nấm bệnh cà chua/dưa leo.

**Thời vụ & lịch mẫu:**

```
Mốc công việc k = ngày_bắt_đầu + offset_days_k(vùng, loài/cây, mùa vụ)
Dự kiến thu hoạch = [ngày_bắt_đầu + min_days, ngày_bắt_đầu + max_days]  (ví dụ cải 25–40 ngày)
Kiểm tra "kịp Tết/dịp": target_date − hôm_nay ≥ thời_gian_tối_thiểu (ngày) của cây/con
```

- Mock 7.7: Tết 2027 ngày 6/2, từ 15/12 còn ~50–53 ngày → gợi ý cải ngọt/cải chíp/xà lách 30–40 ngày, hành/rau mùi 40–45 ngày; su hào/bắp cải không kịp. Các con số là minh họa, phải tính lại theo lịch thực và bảng thời gian sinh trưởng theo vùng.
- Âm lịch chỉ hiển thị cạnh dương lịch; lịch thời vụ lưu theo tháng dương lịch kèm nhãn âm lịch tương ứng từ thư viện lịch.

### 10.9 Bộ test vector kiểm chứng toán & ngoại lệ

| #   | Input                                                                                       | Công thức / kết quả mong đợi                                                                                  | Chênh lệch mock (nếu có)                                                                      |
| --- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| V1  | 2 sào Bắc Bộ                                                                                | `2 × 360 = 720 m²`                                                                                            | —                                                                                             |
| V2  | NPK 16-16-8, 15 g/m²                                                                        | N 2,4 g/m²; P 2,4 g/m²; K 1,2 g/m². 24 gốc × 20 g = 480 g                                                     | Mock 5.3 khớp                                                                                 |
| V3  | AbaGreen 3.6EC, 10 ml/bình, 2 bình                                                          | 32 L nước; 20 ml thuốc; 0,72 g Abamectin                                                                      | Mock 4.8 khớp                                                                                 |
| V4  | Dưa leo phun 12/12 17:30, PHI 6 ngày; xem lúc 15/12 07:30                                   | An toàn từ 18/12 17:30; còn 3d10h; đã qua 2/6 ngày                                                            | Mock 6.1/6.2 khớp                                                                             |
| V5  | Bắp cải phun 15/12 07:30, PHI 7 ngày                                                        | An toàn từ 22/12 07:30; thông báo không trước 22/12 07:30                                                     | Mock 4.7A ngày 22/12 khớp; mock 3.5 ghi 23/12 lệch 1 ngày; mock 1 thông báo 07:00 sớm 30 phút |
| V6  | ToltraVet, liều cuối 16/12 17:00, ngưng 14 ngày                                             | An toàn từ 30/12 17:00; lúc 15/12 07:30 còn 15d9h30                                                           | Mock 8.2/8.3 ghi 31/12/"còn 16 ngày" lệch 1 ngày                                              |
| V7  | Ao 300 m², sâu 1,4 m; 600 rô phi 350 g + 40 trắm 1,2 kg; 3 kg cám; ngày rét 17°C còn 1,5 kg | V=420 m³ (lên 1,5 m: 450 m³, +7,1%); sinh khối 258 kg; mật độ 2,13 con/m²; cám 1,16% → 0,58% sinh khối        | Mock 8.4/7.6 khớp                                                                             |
| V8  | Điểm sức khỏe mock 6 thành phần, trọng số 0,25/0,20/0,15/0,20/0,10/0,10                     | `81,6 → 82`; trung bình cộng đơn giản = 80,2 → không dùng                                                     | Mock hiển thị 82 — cần ghi chú trọng số                                                       |
| V9  | Giá cải ngọt 14.000 đ/kg, +8% so với 7 ngày trước                                           | `P_{t−7} ≈ 12.963` (hoặc 13.000 → +7,7% làm tròn 8%)                                                          | Mock 7.8 khớp minh họa                                                                        |
| V10 | Kho cám gà 25 kg, dùng 3,2 kg/ngày; lợn 9/9 kg; hạn 28/12 xem ngày 15/12                    | 7,8 → "đủ 7 ngày"; 1 ngày; còn 13 ngày                                                                        | Mock 4.3/8.4 khớp                                                                             |
| V11 | Kế hoạch phun 12:00, 34°C, mưa 80% chiều; sáng mai 06:00 19°C, mưa thấp                     | **B** kèm đề xuất 06:00 sáng mai; nếu cố định 12:00/không có khung thay thế → **C**                           | Mock 4.7B khớp tinh thần "Cần cân nhắc"                                                       |
| V12 | Chẩn đoán: p1=0,92, p2=0,41; p1=0,38, p2=0,33                                               | 92%/41%: Δ=51% → Cao; 38%/33% → Thấp "AI chưa chắc"                                                           | Mock 3.5/3.7 khớp minh họa                                                                    |
| V13 | Cá chết hàng loạt, chưa có chỉ số nước                                                      | Ưu tiên kiểm tra môi trường nước trước; không phác đồ hóa học; hướng dẫn liên hệ cán bộ thủy sản/thú y        | BR-AQ-08                                                                                      |
| V14 | Hai loại thuốc cách nhau 3 ngày, đã hết PHI, nhà có trẻ nhỏ                                 | Cộng dồn (n\_active\_recent ≥ 2) → người lớn dùng từ safe\_at, trẻ nhỏ chờ thêm 2 ngày; kết quả B "Cần chú ý" | Mock 6.3 Rau muống khớp                                                                       |

**Ngoại lệ phải xử lý xác định:**

- Thiếu giờ: dùng 23:59 ngày ghi nhận; nếu kết quả rơi đúng ngày biên → hiển thị "Cần chú ý/sát mốc" thay vì An toàn.
- Thiếu PHI/không rõ vật tư: `safe_at = ∞`, không kết luận An toàn (BR-PHI-02); nếu đang kiểm tra trước hành động → tối đa B hoặc C nếu hành động không thể đánh giá.
- Nhiều lần dùng, nhiều hoạt chất, nhiều phạm vi: lấy `max` trên đúng phạm vi; không cộng dồn số ngày nhưng đếm `n_active_recent` cho cảnh báo cộng dồn.
- Thể tích ao thay đổi (mực nước, mưa): cập nhật `V`, tính lại liều và cảnh báo; nếu người dùng nhập liều cũ → hiển thị "liều có thể sai do thể tích đã thay đổi".
- Đổi đơn vị hoặc làm tròn: lưu giá trị gốc + đơn vị gốc, chỉ quy đổi khi tính/hiển thị; không làm tròn trung gian.
- Múi giờ/qua ngày: mọi phép so sánh dùng timestamp tuyệt đối; lịch hiển thị theo ngày địa phương.
- Đàn/cá có nhiều lứa trong cùng ao/chuồng: `scope_id` chỉ rõ lứa/ao; ngưng thuốc thủy sản áp dụng cả ao theo BR-AQ-07.
- Bà bầu/trẻ nhỏ/người già: không thay đổi bản chất PHI mà chỉ thêm khuyến cáo chờ (B_vuln) và ưu tiên cảnh báo; hiển thị rõ ngày của từng nhóm.
- Số tiền/làm tròn: lưu VND integer hoặc decimal 2 chữ số nếu cần; tỷ lệ % hiển thị làm tròn nhưng tổng nhóm nên điều chỉnh phần dư lớn nhất để không lệch 101%.

### 10.10 Danh sách tham số nghiệp vụ cần chuyên gia chốt

| Nhóm      | Tham số                                                                                                                         | Giá trị mock / gợi ý                                                                                                      | Trạng thái                                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Thời gian | PHI/ngưng thuốc khi thiếu dữ liệu                                                                                               | Không kết luận an toàn (`NULL`)                                                                                           | Chốt nguyên tắc; không có default an toàn |
| Thời gian | Giờ mặc định khi chỉ nhập ngày                                                                                                  | 23:59 (bảo thủ)                                                                                                           | Đề xuất chuẩn hóa                         |
| Thời gian | Buffer nhóm nhạy cảm khi cộng dồn `B_vuln`; cửa sổ cộng dồn `w_acc`                                                             | +2 ngày (mock Rau muống 15/12 → bé 17/12); cửa sổ 14 ngày (gợi ý)                                                         | `[cần chốt]`                              |
| Thời gian | Ngưỡng báo trước "sắp hết cách ly"                                                                                              | Tài liệu cũ ghi còn ≤ 2 ngày; mock chỉ hiển thị trạng thái "đang cách ly / còn ngày" — cần thống nhất một ngưỡng cấu hình | `[cần chốt]`                              |
| Dữ liệu   | Ngưỡng đầy đủ `K_full`, `K_warn`                                                                                                | Đề xuất 90% / 70% (mock hiển thị 80% trong ngữ cảnh minh họa)                                                             | `[cần chốt]`                              |
| AI        | `T_high`, `T_low`, `Δ_min`                                                                                                      | Đề xuất 0,80 / 0,50 / 0,15                                                                                                | `[cần chốt]`                              |
| Thiên tai | Ngưỡng mưa/gió/nhiệt độ theo hành động & cây/con; nền thời tiết dùng trong 24–48h                                               | Mock: mưa 80% chiều, 34°C 12h, 19°C sáng; gió nhẹ 8 km/h; rét 11°C; độ ẩm ≥85% kéo dài 4 ngày                             | `[cần chốt theo vùng]`                    |
| Chăn nuôi | `T_death(loài, tuổi, vùng)` cảnh báo đỏ; ngưỡng cảnh báo dịch                                                                   | Chưa có giá trị trong mock; cần thú y chốt                                                                                | `[cần chốt]`                              |
| Thủy sản  | Ngưỡng nhiệt độ/oxy/NH3/NO2/pH theo loài; hệ số `f_T` cho ăn; tỷ lệ sống chuẩn `s_ref` theo tuần                                | Mock: nước 17°C giảm 50% cám; không thả giống nước < 20°C; vôi 2 kg/100 m²                                                | `[cần chốt]`                              |
| Vật tư    | Quy đổi nắp/thìa theo nhà sản xuất; `R_nước` L/bình hoặc L/sào; bình chuẩn 16 L                                                 | Mock AbaGreen 10 ml = 1 nắp, bình 16 L                                                                                    | Chốt theo nhãn + cấu hình                 |
| Điểm số   | Trọng số 6 thành phần điểm sức khỏe; penalty từng `S_k`; ngưỡng risk                                                            | Ví dụ khớp 82: 0,25/0,20/0,15/0,20/0,10/0,10                                                                              | `[cần chốt]`                              |
| Vận hành  | Ngưỡng cảnh báo hết hạn/hết hàng kho (mock 13 ngày, 21 ngày là minh họa); tối đa tiện ích Trang chủ (mock 11); gói Plus/mức giá | Mock 11 tiện ích, sắp hết hạn hiển thị 13/21 ngày; Plus 49k, 10 lượt AI/ngày                                              | `[cần chốt]`                              |

> Tham số hội thoại (ngưỡng tin cậy, `Q_max`, SLA phản hồi, trọng số câu hỏi, TTL phiên/audio…) đã chuyển sang `docs/ke-hoach-ky-thuat.md` §2.6.
>
> Tất cả tham số trên phải có **người phê duyệt, ngày hiệu lực, phạm vi vùng, phiên bản**; thay đổi tham số phải được ghi vào phiên bản rule pack và không làm thay đổi ngầm các `DECISION_CHECK` cũ.

---

## 11. Đặc tả chức năng & ma trận màn hình

### 11.1 Danh mục chức năng theo module

| ID    | Chức năng                                                | Mô tả ngắn                                                                                                                                                                                                                                                        | Pha                                                                 |
| ----- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| F1.1  | Trang chủ cá nhân hóa                                    | Thời tiết + cảnh báo, thẻ Trang trại (điểm sức khỏe, số lượng, chip lĩnh vực), việc hôm nay, sắp thu hoạch/xuất bán; biến thể chưa khai báo có CTA khai báo + "Dùng ngay"                                                                                         | R1                                                                  |
| F1.2  | Trợ lý AI bottom sheet                                   | Gọi từ mọi màn hình, mang ngữ cảnh màn hình/đơn vị hiện tại; chat chữ/giọng nói/ảnh; nghe đọc; nguồn; gợi ý câu hỏi; chuyển ý định ghi dữ liệu sang luồng hội thoại có xác nhận (7.11)                                                                            | R1                                                                  |
| F1.3  | Tất cả tiện ích & tùy chỉnh                              | Thư viện tiện ích theo nhóm; ghim/sắp xếp (mock tối đa 11 ô Trang chủ)                                                                                                                                                                                            | R2                                                                  |
| F1.4  | Thông báo                                                | Nhắc lịch, cảnh báo thời tiết/dịch, cách ly/ngưng thuốc, kết quả AI nền, cộng đồng; gộp buổi sáng; ưu tiên an toàn                                                                                                                                                | R1                                                                  |
| F2.1  | Splash & giới thiệu                                      | 3 màn giá trị: hỏi gì cũng có AI; phun đúng – thu hoạch an toàn; rau nhà – bữa ăn khỏe                                                                                                                                                                            | R1                                                                  |
| F2.2  | Đăng nhập SĐT + OTP                                      | Giới hạn gửi OTP, chống spam; (mock có Zalo/Google/Apple — chờ chốt)                                                                                                                                                                                              | R1                                                                  |
| F2.3  | Chọn cách bắt đầu                                        | Dùng ngay / Khai báo trang trại (5 bước, bỏ qua được)                                                                                                                                                                                                             | R1                                                                  |
| F2.4  | Wizard khai báo / Khai báo bằng hội thoại                | Vị trí (Tỉnh/Xã) → Loại hình sản xuất → Cây/con → Chi tiết theo loại → Mục tiêu & người cần chú ý; hỗ trợ giọng nói/ảnh; có đường “Khai báo bằng giọng nói” dùng chung luồng 7.11, wizard chỉ để xem/sửa các ô đã điền                                            | R1                                                                  |
| F2.5  | Quản lý nhiều trang trại/khu vực                         | Một hộ nhiều FARM (R2; mock Plus 5), nhiều SITE trong FARM; R1 hỗ trợ 1 FARM với nhiều SITE                                                                                                                                                                       | R1/R2                                                               |
| F3.1  | Chat AI                                                  | Text/giọng nói/ảnh; tự lấy ngữ cảnh trang trại; câu trả lời có nguồn, nghe đọc, đánh giá hữu ích                                                                                                                                                                  | R1                                                                  |
| F3.2  | Lịch sử hỏi đáp                                          | Tìm kiếm, lọc chủ đề, gắn theo cây/con/ao                                                                                                                                                                                                                         | R1                                                                  |
| F3.3  | Chẩn đoán cây qua ảnh                                    | Camera hướng dẫn, xem lại, phân tích, kết quả theo IPM, độ tin cậy, khả năng khác, phản hồi                                                                                                                                                                       | R1                                                                  |
| F3.4  | Chẩn đoán vật nuôi/cá                                    | Ảnh + bộ câu hỏi triệu chứng + hành vi/nước; cảnh báo đỏ dịch bệnh (ưu tiên hơn ảnh)                                                                                                                                                                              | R1 (gà) / R2 (cá)                                                   |
| F3.5  | Nhận diện cây/con                                        | Nhận diện loài → gợi ý thêm vào trang trại, giai đoạn/nhu cầu chăm sóc                                                                                                                                                                                            | R1                                                                  |
| F3.6  | Xử lý lỗi & offline                                      | Ảnh mờ, AI chưa chắc, mất mạng (lưu ảnh hàng đợi), phân tích khi có mạng                                                                                                                                                                                          | R1                                                                  |
| F3.7  | Hội thoại tạo/sửa dữ liệu (0-text-first)                 | Hiểu ý định và thông tin từ giọng nói/chữ/chip/ảnh/GPS; hỏi mỗi lượt 1 câu ngắn có chip/giọng nói/"Để sau"; thẻ xác nhận trước khi lưu; sửa từng thông tin; tạo nhanh khu vực/cây-đàn-ao/nhật ký/nhắc việc/thu hoạch; 0 trường gõ tay bắt buộc; fallback biểu mẫu | R1 (cây, gà, nhật ký, nhắc việc, thu hoạch); R2 mở ao, chi phí, kho |
| F4.1  | Đọc nhãn vật tư                                          | OCR + đối chiếu CSDL: tên, hoạt chất, loại, nhóm độc, đối tượng, liều theo đơn vị dân gian, cách ly/ngưng thuốc, chống chỉ định, độc cá/ong, bảo hộ, hạn dùng; giải thích dễ hiểu                                                                                 | R1                                                                  |
| F4.2  | Tra cứu vật tư                                           | Theo tên/hoạt chất/đối tượng/cây-con; chip nhóm; hiển thị nhóm độc, cách ly                                                                                                                                                                                       | R1                                                                  |
| F4.3  | Kho vật tư                                               | Vật tư đang có, số lượng, hạn dùng, cảnh báo sắp hết hạn/hết hàng, thuốc bị loại khỏi danh mục                                                                                                                                                                    | R2/R3                                                               |
| F4.4  | Kiểm tra trước hành động                                 | Tưới/bón/phun/dùng thuốc/tiêm/thả giống/cho ăn/xử lý nước/thu hoạch; Rule Engine A/B/C + lý do + đề xuất                                                                                                                                                          | R1                                                                  |
| F4.5  | Ghi nhật ký từ kết quả kiểm tra                          | 1 chạm; tự mở/ kéo dài cửa sổ an toàn; hỗ trợ ghi đè có cảnh báo                                                                                                                                                                                                  | R1                                                                  |
| F5.1  | Trang trại / tổng quan                                   | Danh sách cây/đàn/ao theo chip lĩnh vực, trạng thái sức khỏe, cách ly/ngưng thuốc, việc cần làm, điểm sức khỏe                                                                                                                                                    | R1                                                                  |
| F5.2  | Chi tiết cây/con/ao                                      | Giai đoạn, tuổi/ngày nuôi, sức khỏe, nước/dinh dưỡng/sâu bệnh, timeline nhật ký, dự kiến thu hoạch, quy trình chuẩn                                                                                                                                               | R1                                                                  |
| F5.3  | Nhật ký sản xuất                                         | Dòng sự kiện append/điều chỉnh; tự sinh + thủ công + hội thoại giọng nói/chip (7.11; câu nói nhiều ý tách thành nhiều draft; xác nhận gộp) + 1 chạm; ảnh, chi phí, người ghi, offline, lọc lĩnh vực                                                               | R1                                                                  |
| F5.4  | Lịch chăm sóc & nhắc nhở                                 | Sinh từ template; AI đề xuất dời theo thời tiết; nhắc tự do; gộp thông báo sáng; tối đa 2–3 việc/ngày                                                                                                                                                             | R1                                                                  |
| F5.5  | Quy trình trồng/nuôi mẫu                                 | Template theo cây/con × vùng; ngày bắt đầu + offset; nhà leo/ẩn theo pha                                                                                                                                                                                          | R1 (nền) / R2 (đầy đủ UI)                                           |
| F5.6  | Báo cáo sức khỏe                                         | R1 tóm tắt tuần có nghe đọc; R2 báo cáo tháng: điểm 0–100, thành phần, biểu đồ, rủi ro, đề xuất, chia sẻ                                                                                                                                                          | R1/R2                                                               |
| F5.7  | Đánh giá rủi ro                                          | Thời tiết, sâu bệnh, vật nuôi, ao cá, hóa chất/tồn dư, dinh dưỡng đất; mức Cao/TB/Thấp + việc nên làm                                                                                                                                                             | R2                                                                  |
| F6.1  | Trung tâm an toàn thực phẩm                              | Tổng hợp cây đang cách ly, đàn/ao ngưng thuốc, cần chú ý, an toàn; lịch sử dùng vật tư 30 ngày                                                                                                                                                                    | R1                                                                  |
| F6.2  | Chi tiết cửa sổ an toàn                                  | Đếm ngược, các lần dùng cấu thành, thuốc/hoạt chất/liều, ngày an toàn, nhắc hết cách ly, giải thích                                                                                                                                                               | R1                                                                  |
| F6.3  | Kiểm tra trước thu hoạch/xuất bán                        | Chọn đối tượng; 3 kết quả An toàn/Cần chú ý/Chưa nên; tách nhóm nhạy cảm; độ đầy đủ dữ liệu; miễn trừ                                                                                                                                                             | R1                                                                  |
| F6.4  | Ghi nhận thu hoạch/xuất bán                              | Sản lượng, ngày giờ, ảnh, chất lượng, mục đích; cập nhật năng suất/chi phí; thu liên tục trứng/sữa                                                                                                                                                                | R1                                                                  |
| F6.5  | Hồ sơ nguồn gốc & QR                                     | Snapshot lô, chọn trường công khai, QR, trang công khai ghi "tự khai báo", chia sẻ Zalo                                                                                                                                                                           | R3                                                                  |
| F7.1  | Thời tiết & cảnh báo                                     | Theo xã, 24h/7 ngày, mưa %, khung giờ phun, chỉ số nông nghiệp, cảnh báo cây/con/ao kèm hành động                                                                                                                                                                 | R1                                                                  |
| F7.2  | Thời vụ – mùa vụ                                         | Lịch thời vụ tháng theo vùng, âm lịch, gợi ý "kịp Tết", lịch chăn nuôi/thủy sản, hỏi nhanh                                                                                                                                                                        | R1/R2                                                               |
| F7.3  | Sức khỏe & dinh dưỡng                                    | Kiến thức an toàn thực phẩm, tác hại dùng thuốc sai, dinh dưỡng rau củ; thực đơn từ vườn (R3); không tuyên bố chữa bệnh                                                                                                                                           | R1 (bài viết) / R3 (thực đơn)                                       |
| F7.4  | Thực đơn & chi tiết món                                  | Ưu tiên nông sản an toàn từ vườn, lọc nhu cầu (trẻ nhỏ/người cao tuổi/bà bầu/tiểu đường), dinh dưỡng ước tính, danh sách đi chợ                                                                                                                                   | R3                                                                  |
| F7.5  | Bài viết kiến thức                                       | CMS nội dung đã duyệt; hiển thị nguồn/tác giả/thời gian đọc                                                                                                                                                                                                       | R2                                                                  |
| F7.6  | Giá nông sản & vật tư                                    | Giá theo chợ/vùng, xu hướng 7/30/90 ngày, cảnh báo ngưỡng; chỉ bật vùng có dữ liệu                                                                                                                                                                                | R2                                                                  |
| F7.7  | Chi phí & năng suất / Sổ thu chi                         | Ghi chi/mua/bán (giọng nói, hóa đơn); cơ cấu chi phí, sản lượng, giá trị tồn ước tính, lãi/lỗ theo vụ/lứa; chế độ đơn giản cho nông hộ                                                                                                                            | R2                                                                  |
| F7.8  | Cộng đồng                                                | Đăng câu hỏi kèm ảnh, chia sẻ ca chẩn đoán, bình luận, chuyên mục; kiểm duyệt, chặn quảng bá thuốc cấm                                                                                                                                                            | R3                                                                  |
| F7.9  | Cá nhân & hộ gia đình                                    | Hồ sơ, thành viên/hộ, người cần chú ý, cài đặt thông báo/chữ lớn/đơn vị/ngôn ngữ, quyền riêng tư, xuất/xóa dữ liệu, gói dịch vụ (nếu có)                                                                                                                          | R1                                                                  |
| F8.1  | Hồ sơ đàn / Sổ đàn                                       | Tạo đàn, loài, mục đích, ngày tuổi, số con; biến động theo sự kiện; nhiều đàn                                                                                                                                                                                     | R1 (gà) / R2 (lợn nếu chốt)                                         |
| F8.2  | Nhật ký đàn                                              | Cho ăn, thuốc, vắc-xin, chết/loại, nhập, cân mẫu, thu trứng/sữa; ghi nhanh 1 chạm/giọng nói, offline                                                                                                                                                              | R1                                                                  |
| F8.3  | Lịch tiêm phòng & chăm sóc                               | Template theo loài × mục đích × ngày tuổi; nhắc nhở; ghi nhận đã tiêm; mũi nhắc                                                                                                                                                                                   | R1                                                                  |
| F8.4  | Chẩn đoán bệnh vật nuôi                                  | Ảnh/video + phân + bộ câu hỏi triệu chứng; cảnh báo đỏ nghi dịch; cách ly, hướng dẫn thú y                                                                                                                                                                        | R1 (gà)                                                             |
| F8.5  | Đọc nhãn thuốc thú y, vắc-xin, thức ăn                   | Như F4.1 + thời gian ngưng thuốc theo thịt/trứng/sữa, chống chỉ định đang đẻ/cho sữa                                                                                                                                                                              | R1                                                                  |
| F8.6  | Kiểm tra trước dùng thuốc/tiêm/xuất bán                  | Rule Engine A/B/C; tách nhóm điều trị; ghi sổ đàn; mở cửa sổ ngưng thuốc                                                                                                                                                                                          | R1                                                                  |
| F8.7  | Tính liều chăn nuôi                                      | Theo mg/kg thể trọng × tổng đàn hoặc lít nước uống/thức ăn; hiển thị công thức, đơn vị dân gian                                                                                                                                                                   | R1                                                                  |
| F8.8  | Ngưng thuốc & kiểm tra trước giết mổ/xuất bán/dùng trứng | Tách thịt/trứng/sữa; cờ "Không nên dùng" cho trứng/sữa; kiểm tra trước bán/xuất chuồng                                                                                                                                                                            | R1                                                                  |
| F8.9  | Cảnh báo dịch theo khu vực + danh bạ thú y               | Danh bạ thú y xã/tỉnh (R1); cảnh báo dịch tự động theo nguồn (R3)                                                                                                                                                                                                 | R1/R3                                                               |
| F8.10 | Hiệu quả đàn                                             | Tỷ lệ sống, FCR, tỷ lệ đẻ, chi phí/kg, so sánh lứa — tính nền, ẩn khỏi màn nông hộ                                                                                                                                                                                | R2/R3                                                               |
| F8.11 | Gia súc lớn & sinh sản                                   | Cá thể, phối giống, mang thai, đẻ, cai sữa — ngoài phạm vi hiện tại                                                                                                                                                                                               | R3+                                                                 |
| F9.1  | Hồ sơ ao/bể & lứa thả                                    | Loại, diện tích, độ sâu → thể tích, sục khí, nguồn nước; loài, ngày thả, số lượng/cỡ giống; cảnh báo mật độ                                                                                                                                                       | R2                                                                  |
| F9.2  | Nhật ký ao                                               | Cho ăn, cá chết, thay nước, xử lý, thuốc, cân mẫu; offline                                                                                                                                                                                                        | R2                                                                  |
| F9.3  | Quan sát/chỉ số nước                                     | Nhập chỉ số tùy chọn, ngưỡng theo loài, biểu đồ xu hướng, cảnh báo; không bắt buộc đo                                                                                                                                                                             | R2                                                                  |
| F9.4  | Đọc que/bộ test nước bằng ảnh                            | AI so màu, người dùng xác nhận; tin cậy thấp → nhập tay                                                                                                                                                                                                           | R3                                                                  |
| F9.5  | Cảnh báo thiếu oxy theo thời tiết                        | Thông báo tối hôm trước: bật sục khí đêm, giảm/ngừng ăn, kiểm tra cá nổi đầu rạng sáng                                                                                                                                                                            | R2                                                                  |
| F9.6  | Gợi ý cho ăn hằng ngày                                   | Theo sinh khối ước tính × tỷ lệ theo cỡ cá/nhiệt độ; giảm/ngừng khi nước xấu, rét, bệnh                                                                                                                                                                           | R2                                                                  |
| F9.7  | Chẩn đoán bệnh cá                                        | Ảnh thân/mang/vây + hành vi + nước; ưu tiên kiểm tra môi trường khi cá chết hàng loạt                                                                                                                                                                             | R2                                                                  |
| F9.8  | Tính liều theo thể tích/diện tích                        | Hóa chất, vôi, men vi sinh, thuốc; hiển thị lít nước/thể tích ao, bình/sào                                                                                                                                                                                        | R2                                                                  |
| F9.9  | Kiểm tra trước hành động & ngưng thuốc ao                | Thả giống, cho ăn, xử lý nước, thay nước, thu cá; ngưng thuốc cả lứa                                                                                                                                                                                              | R2                                                                  |
| F9.10 | Aquaponics                                               | Quy tắc chung cá + rau (BR-AQ-10, BR-X-01)                                                                                                                                                                                                                        | R3                                                                  |
| F9.11 | Cảm biến IoT                                             | Tự động nhận nhiệt độ, pH, oxy                                                                                                                                                                                                                                    | R3+                                                                 |
| F9.12 | Hiệu quả lứa nuôi                                        | Tỷ lệ sống, FCR, năng suất, chi phí/kg — tính nền                                                                                                                                                                                                                 | R3                                                                  |
| F10.1 | Nhập & duyệt kho tri thức                                | CRUD `KNOWLEDGE_ITEM`, trạng thái Nháp/Chờ duyệt/Đã duyệt/Hết hiệu lực, lịch rà soát, lịch sử phiên bản                                                                                                                                                           | R1                                                                  |
| F10.2 | Quản trị nguồn & danh mục vật tư                         | `DATA_SOURCE`, giấy phép/hợp đồng; nhập/cập nhật danh mục thuốc, phân bón, thuốc thú y, vắc-xin, thức ăn, hóa chất; tự vô hiệu khi thuốc bị loại                                                                                                                  | R1                                                                  |
| F10.3 | Cấu hình vùng & quy đổi                                  | `REGION`, `PROVINCE`, `COMMUNE`, ánh xạ/ghi đè vùng, `UNIT_CONVERSION`, `LOCAL_NAME`, `REGION_COVERAGE`                                                                                                                                                           | R1                                                                  |
| F10.4 | Quản trị câu hỏi chưa có dữ liệu & phản hồi              | `UNANSWERED_QUESTION`, phản hồi "Không đúng", hàng đợi rà soát, thống kê độ phủ                                                                                                                                                                                   | R1                                                                  |
| F10.5 | Rule pack & tham số                                      | Cấu hình ngưỡng, trọng số, phiên bản rule pack, phê duyệt/ngày hiệu lực, log kiểm toán                                                                                                                                                                            | R1                                                                  |
| F10.6 | Danh bạ khuyến nông/thú y                                | `EXTENSION_CONTACT` theo xã/tỉnh, số điện thoại, giờ làm việc; hiển thị lối thoát trong app                                                                                                                                                                       | R1                                                                  |
| F10.7 | Quản lý nội dung & giám sát chất lượng hội thoại         | Quản lý bộ câu hỏi mẫu/chip, từ điển tên gọi địa phương/tên chung, câu hỏi hỏi-lại; xem phiên/bản nháp lỗi, độ chính xác nhận diện, câu hỏi thường bị bỏ qua; quản lý phiên bản nội dung/ngưỡng; không giữ bản ghi âm thô quá thời hạn                            | R1                                                                  |

### 11.2 Ma trận màn hình mock DS v2 & pha

Mock DS v2 gồm **97 entry**: 4 board design system (`01 Nền tảng`, `02 Component cơ bản`, `03 Mẫu chuyên biệt`, `DS: lĩnh vực`), các biến thể Trang chủ/Trợ lý AI/Tiện ích/Thông báo, nhóm màn 2.1–2.6, 3.1–3.7, 4.1–4.8, 5.1–5.6, 6.1–6.5, 7.1–7.11, 8.1–8.5 và 3 nhóm kịch bản xuyên suốt. Ngoài mock hiện có, các màn dưới đây là **thiết kế tham chiếu**, không đồng nghĩa phát hành ngay.

| Module / nhóm màn          | Tên màn / board trong mock                                                                                                                                                                                                                                                                                                                                 | Pha triển khai                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Design System              | 01 Nền tảng; 02 Component cơ bản; 03 Mẫu chuyên biệt; DS: lĩnh vực                                                                                                                                                                                                                                                                                         | Nền tảng thiết kế                                                                        |
| M1 · Khung & Trang chủ     | Trang chủ (390×844 & toàn trang); Trang chủ chưa khai báo; Trợ lý AI bottom sheet; Tất cả tiện ích; Tùy chỉnh tiện ích; Thông báo                                                                                                                                                                                                                          | R1 (tùy chỉnh tiện ích chi tiết R2)                                                      |
| M2 · Onboarding            | 2.1 Splash; 2.2 Giới thiệu 1–3; 2.3 Đăng nhập & OTP; 2.4 Chọn cách bắt đầu; 2.5 Bước 1 Vị trí; Bước 2 Loại hình sản xuất; Bước 3 Cây trồng, vật nuôi; Bước 4 Chi tiết từng loại; Bước 5 Mục tiêu; 2.6 Hoàn tất                                                                                                                                             | R1                                                                                       |
| M3 · Trợ lý AI & chẩn đoán | 3.1 Chat AI (mới mở, hội thoại, giọng nói); 3.2 Lịch sử hỏi đáp; 3.3 Camera chẩn đoán, xem lại ảnh; 3.4 Đang phân tích; 3.5 Kết quả chẩn đoán; 3.6 Nhận diện cây; 3.7 Lỗi ảnh mờ, AI chưa chắc, mất mạng; Trợ lý AI; Hội thoại AI; Hỏi bằng giọng nói                                                                                                      | R1 (cây, gà); R2 (cá, vật nuôi khác)                                                     |
| M4 · Vật tư & kiểm tra     | 4.1 Chụp nhãn vật tư; Kết quả đọc nhãn thuốc; Kết quả đọc nhãn phân bón; 4.2 Tra cứu vật tư; 4.3 Kho vật tư; 4.4 Chọn hành động; 4.5 Cây và vật tư; 4.6 AI đang đánh giá; 4.7 A/B/C; 4.8 Đã ghi nhật ký                                                                                                                                                    | R1 (4.3 R2/R3)                                                                           |
| M5 · Trang trại & nhật ký  | 5.1 Trang trại tổng quan; 5.2 Chi tiết cây · Cà chua L1; 5.3 Nhật ký sản xuất, Thêm nhật ký; 5.4 Lịch chăm sóc, Tạo nhắc nhở, Quy trình mẫu; 5.5 Báo cáo sức khỏe; 5.6 Đánh giá rủi ro                                                                                                                                                                     | R1 (5.5/5.6 chi tiết R2)                                                                 |
| M6 · An toàn thực phẩm     | 6.1 An toàn thực phẩm (cách ly & ngưng thuốc); 6.2 Chi tiết thời gian cách ly; 6.3 Kiểm tra trước thu hoạch, bán; Kết quả An toàn/Cần chú ý/Chưa nên thu hoạch; 6.4 Ghi nhận thu hoạch; 6.5 Hồ sơ nguồn gốc, Trang công khai khi quét QR; 1 Thông báo hết cách ly; 1 Bắp cải an toàn thu hoạch; 1 Ghi nhận thu hoạch bắp cải; 3 Kiểm tra thu hoạch dưa leo | R1 (6.5 R3; thông báo/kết quả demo R1)                                                   |
| M7 · Tiện ích & dinh dưỡng | 7.1 Sức khỏe & dinh dưỡng; 7.2 Thực đơn từ vườn; 7.3 Chi tiết món ăn (Canh cải ngọt nấu tôm, Bắp cải xào tỏi); 7.4 Dinh dưỡng rau củ; 7.5 Bài viết kiến thức (5 dấu hiệu rau tồn dư thuốc); 7.6 Thời tiết; 7.7 Thời vụ mùa vụ; 7.8 Giá nông sản & vật tư, Chi tiết giá; 7.9 Chi phí & năng suất; 7.10 Cộng đồng, Đặt câu hỏi; 7.11 Cá nhân                 | R1: 7.6, 7.7, 7.11, bài viết an toàn; R2: giá, chi phí, 7.3/7.5; R3: thực đơn, cộng đồng |
| M8 · Chăn nuôi             | 8.1 Chẩn đoán cầu trùng gà; 8.2 Đọc nhãn thuốc thú y, Kiểm tra thuốc cho đàn gà; 8.3 Thời gian ngưng thuốc; 8.4 Sổ đàn, Đàn gà ta, Lợn thịt; 8.5 Lịch tiêm phòng                                                                                                                                                                                           | R1: gà (8.1–8.3, 8.4 gà, 8.5); Lợn: chờ chốt pháp lý (R2+)                               |
| M9 · Thủy sản              | 8.1 Chẩn đoán nấm thủy mi cá; 8.4 Sổ ao cá; các thành phần ao trong Trang trại/Nhật ký/Lịch                                                                                                                                                                                                                                                                | R2                                                                                       |
| Kịch bản xuyên suốt        | 1 · Chẩn đoán sâu tơ bắp cải; Thông báo hết cách ly 22/12; Bắp cải an toàn thu hoạch; Ghi nhận thu hoạch bắp cải; Gợi ý thực đơn bắp cải; Bắp cải xào tỏi; 2 · Lịch vừa thêm việc; 3 · Kiểm tra thu hoạch dưa leo                                                                                                                                          | R1 (bỏ phần thực đơn nếu chưa mở)                                                        |

### 11.3 Màn hình cần bổ sung / hoàn thiện ngoài mock hiện có

- **Hội thoại nhập liệu 0-text (ưu tiên bổ sung R1):** nút micro lớn/xúc giác rõ, trạng thái “Đang nghe…”/“Không nghe rõ”, bong bóng hỏi 1 câu + chip lớn + nút “Nghe đọc” + lựa chọn **Không biết/Để sau**; thẻ xác nhận bản nháp nhiều dòng (`+ Luống mới`, `+ Cây trồng`, `+ Nhật ký`, `+ Nhắc việc`) với nút **[Đúng, lưu]**, **[Sửa]** (mở bottom sheet từng trường bằng chip/voice), **[Hủy]**; badge `~` ước tính, `?` thiếu, nguồn `context/default`; trạng thái lưu thành công có “Xem lịch chăm sóc”/“Hoàn tác”; trạng thái loài `UNVERIFIED` (“Chưa có quy trình”); hàng đợi offline “chờ mạng/chờ chuyển lời”; fallback bàn phím/form ở mọi bước.
- **Onboarding bước 4:** bổ sung form có điều kiện cho đàn (loài, mục đích, số con, ngày tuổi/ngày nhập, vắc-xin đã tiêm) và ao/bể (loại, diện tích, độ sâu, sục khí, lứa thả) — mock hiện chỉ có trường cây.
- **Bộ câu hỏi triệu chứng có cấu trúc** (gà/vật nuôi/cá) và **màn cảnh báo đỏ nghi dịch** với nút gọi thú y khẩn cấp, hướng dẫn xử lý xác/cách ly.
- **Màn danh bạ khuyến nông/thú y xã** (gọi điện, giờ làm việc, loại hỗ trợ) và lối vào từ màn AI chưa chắc/cảnh báo đỏ.
- **Màn nhập/ quan sát môi trường nước:** form chỉ số tùy chọn, biểu đồ xu hướng, ngưỡng theo loài, ảnh que test (R3), câu hỏi quan sát nhanh ("cá có nổi đầu sáng sớm không?", "nước màu gì?").
- **Màn tính liều & kiểm tra trước hành động cho đàn/ao** (hiện 4.4–4.7 mock mới minh họa phun thuốc cây; cần biến thể cho thuốc thú y, tiêm phòng, thả giống, xử lý nước, cho ăn).
- **Màn cài đặt quyền riêng tư/xuất-xóa dữ liệu, quản lý thành viên hộ, đăng nhập Zalo/Google/Apple** (nếu chốt) và **trạng thái rỗng/lỗi offline** cho từng module chính.
- **Màn đồng bộ offline & xung đột dữ liệu** (hàng đợi nhật ký/ảnh, trạng thái "chờ mạng", hoàn tác).

---

## 12. Đối chiếu Mock DS v2 & QA thiết kế

### 12.1 Design tokens (từ board 01 Nền tảng)

**Màu sắc:**

| Nhóm            | Token      | Hex       | Dùng cho                      |
| --------------- | ---------- | --------- | ----------------------------- |
| Xanh lá chính   | green-700  | `#1B7A34` | Chữ xanh trên nền mint        |
|                 | green-600  | `#1E8B3C` | Nút chính, chip chọn          |
|                 | green-500  | `#36AD4A` | Icon, nút giữa, minh họa      |
|                 | green-300  | `#8CC441` | Điểm nhấn lá, biểu đồ         |
| Mint nền & viền | mint-50    | `#F3FAF4` | Nền thẻ, ô icon               |
|                 | mint-100   | `#E4F5E8` | Khối banner, header thẻ       |
|                 | mint-200   | `#CDEAD3` | Viền thẻ 1 px                 |
|                 | header     | `#E8F1EB` | Nền thanh tiêu đề trang con   |
| Xanh dương phụ  | blue-600   | `#0A6FC2` | Nút phụ, liên kết             |
|                 | blue-500   | `#1E88D9` | Icon liên hệ                  |
|                 | blue-50    | `#EAF3FC` | Nền nút viền xanh             |
|                 | sky-100    | `#D8F1FA` | Bầu trời, đầu gradient        |
| Trạng thái      | yellow-500 | `#F5A623` | Cần chú ý, nhắc lịch          |
|                 | yellow-50  | `#FFF6E0` | Nền chú ý (chữ `#7A5200`)     |
|                 | red-500    | `#E5484D` | Nguy hiểm, giảm giá           |
|                 | red-50     | `#FDECEC` | Nền nguy hiểm (chữ `#B42318`) |
| Trung tính      | ink        | `#10261A` | Chữ chính (xanh-đen)          |
|                 | ink-2      | `#5F6F66` | Chữ phụ, "Tất cả »"           |
|                 | line       | `#E4ECE6` | Đường kẻ trong thẻ            |
|                 | band       | `#EEF3EF` | Dải ngăn section 8 px         |
|                 | white      | `#FFFFFF` | Nền trang                     |

- Gradient khối nổi bật: `180° #D8F1FA → #E4F5E8`; gradient bầu trời header: `#F7FBFC → #DDF1F8`.
- Trạng thái dùng **nền nhạt + chữ đậm màu + luôn có icon**; không dùng khối màu bão hòa lớn.
- Nguyên tắc "viền trước, bóng sau": thẻ mặc định nền `#F3FAF4`, viền `1px #CDEAD3`; phần tử nổi (ô tìm kiếm, thanh nav) `0 4px 12px rgba(16,38,26,.06)`; chỉ CTA chính có quầng xanh (ví dụ `0 6px 16px rgba(46,158,71,0.28)`).

**Typography — Be Vietnam Pro** (tiêu đề SemiBold 600, nội dung Regular 400; không dùng Bold dày):

| Vai trò          | Cỡ / dòng | Weight | Mẫu mock                                                          |
| ---------------- | --------- | ------ | ----------------------------------------------------------------- |
| Display          | 26/34     | 600    | "Nhận diện thông minh"                                            |
| Tiêu đề section  | 20/28     | 600    | "Giá cả thị trường"                                               |
| Tiêu đề thẻ      | 17/24     | 600    | "Mô hình trồng cải ngọt trong nhà lưới"                           |
| Số liệu          | 20/28     | 500    | "14.000 vnđ/kg"                                                   |
| Body L           | 16/24     | 400    | "Tự động nhận diện cây trồng và chẩn đoán sâu bệnh bằng hình ảnh" |
| Body             | 15/22     | 400    | "Học hỏi bà con Đông Anh trồng rau an toàn cho gia đình…"         |
| Nút              | 17/24     | 500    | "Chụp ảnh · Kết nối · Mua gói"                                    |
| Liên kết         | 15/22     | 400    | "Chợ Long Biên"                                                   |
| Caption/nhãn tab | 13/18     | 400    | "Trang chủ · Khu vườn · Cộng đồng"                                |

- Không dùng chữ nhỏ hơn **12 px**. Chế độ **"Chữ lớn"** trong Cài đặt nhân toàn bộ thang chữ **×1,15**.
- Lưu ý thuật ngữ: caption mock còn ghi "Khu vườn" trong khi DS lĩnh vực thống nhất "Trang trại"; khi build đổi thành "Trang trại" trong tất cả nhãn.

**Bo góc, khoảng cách, chiều sâu:**

| Thành phần       | Bo góc | Thành phần    | Bo góc          |
| ---------------- | ------ | ------------- | --------------- |
| Nút, chip (pill) | 999 px | Ảnh thumbnail | 12 px           |
| Thẻ              | 20 px  | Thanh nav     | 24 px 24 px 0 0 |
| Khối trong thẻ   | 16 px  | Nút tròn      | 999 px (52×52)  |

- Hệ khoảng cách **4 pt**: 4 (icon–chữ) · 8 (dải ngăn section, khoảng nhỏ) · 12 (giữa thẻ cuộn ngang) · 16 (padding thẻ) · 20 (lề màn hình) · 24 (padding trên/dưới section) · 32 (khối AI) · 40 (onboarding, trạng thái rỗng). Chiều rộng thẻ mock = 350 px trên màn 390 px (390 − 2×20).
- Nút: L 52 px (CTA chính), M 44 px (cặp nút trong thẻ); nút thẻ trắng dùng cho lối tắt liên hệ.
- Icon line nét 1,5 px (DS lĩnh vực bổ sung icon nét 1,85 px, màu xanh 700, ô trắng viền mint); icon thanh điều hướng lồng họa tiết lá; minh họa phẳng màu dịu: lá `#5FAF4E/#3F8F3A`, chậu cam đất `#F28C5B`, khung quét mint `#9ED9B0`.
- Header rộng 390 px: logo căn giữa, nút tròn trắng hai bên; Trang chủ có header phong cảnh + ô tìm kiếm đè lên; trang con nền mint nhạt.

### 12.2 Component & mẫu chuyên biệt

- **Button:** bo tròn hoàn toàn; trạng thái Mặc định / Đang nhấn / Vô hiệu / Đang tải.
- **Input, chip, badge, thẻ, banner, thanh nav:** thẻ phẳng viền mint; card giá nông sản, thẻ chuyên gia, thẻ bài viết, banner CTA (mock: "Gói NomoGreen Plus: AI không giới hạn & hồ sơ nguồn gốc"), thẻ nhắc việc, thẻ cảnh báo thời tiết, thẻ bài đăng cộng đồng.
- **Kết quả AI dạng "đèn giao thông":** nền nhạt theo trạng thái (An toàn `#F0F9F2` / Cần chú ý `#FFF9EA` / Không nên `#FEF2F2`), kết luận 1 câu, tiêu chí ✓ ! ✕, một nút hành động chính, một nút phụ.
- **Đếm ngược cách ly/ngưng thuốc:** vòng = số ngày đã qua / thời gian cách ly (đỏ khi còn hơn nửa thời gian, vàng khi gần hết, xanh khi an toàn), chạy 600 ms khi mở; text lớn số ngày/giờ, trạng thái, ghi chú.
- **Bong bóng chat AI:** ảnh người dùng, câu trả lời kết luận ngắn + thẻ lý do/đề xuất + CTA "Thêm vào lịch"/"Hỏi chuyên gia"; trạng thái đang phân tích; chip câu hỏi gợi ý.
- **Biểu đồ:** đường giá 30 ngày, cột chi phí, điểm sức khỏe tuần; có nhãn đơn vị và nguồn.
- **Lớp phủ & trạng thái:** bottom sheet "Ghi lại việc vừa làm", hộp thoại xác nhận (mock "Luống cải ngọt sẽ khóa thu hoạch 7 ngày, đến hết 22/12"), toast có Hoàn tác, trạng thái rỗng ("Vườn chưa có cây nào — Thêm cây đầu tiên"), lỗi mất kết nối ("Thử lại").
- **Mẫu thẻ đàn & trạng thái dùng chung:** thẻ đàn gà hiển thị số con, cơ cấu (30 thịt, 12 mái), trọng lượng TB, trứng/ngày, trạng thái ngưng thuốc + ngày bán được; thẻ ngưng thuốc dùng cùng vòng đếm với cách ly; lịch tiêm phòng dạng timeline ngày `18 Th12`, `25 Th11`; bảng thuật ngữ DS lĩnh vực thống nhất "Trang trại", "Thời gian cách ly" (chỉ cây trồng), "Thời gian ngưng thuốc" (vật nuôi/cá), "Sổ đàn", "Thu hoạch, xuất bán".

**Màu minh họa vật nuôi (chỉ dùng cho minh họa, không dùng làm màu lĩnh vực/trạng thái):** gà ta nền `#F6EAD8`, lợn `#F8E3E8`, cá rô phi `#E3EEF3`, cá trắm cỏ `#E9EEDC`, trứng gà `#F6EEDD`; bài trạng thái dùng chung: An toàn, Chờ đủ ngày, Cần chú ý, Không được dùng.

### 12.3 Kịch bản xuyên suốt trong mock

1. **Chẩn đoán cây:** Chụp lá bắp cải → kết quả **sâu tơ** (tin cậy 94%, mức vừa, IPM: canh tác → Bt sinh học → hóa học Abamectin theo nhãn).
2. **Đọc nhãn & kiểm tra trước phun:** Chụp nhãn AbaGreen 3.6EC (Abamectin 3.6%, nhóm độc II, cách ly 7 ngày, độc ong/cá) → chọn bắp cải luống 6, 10 ml/bình 16 lít, sáng nay → kiểm tra → **A Phù hợp** (đúng đối tượng sâu tơ, đúng liều, không mưa 24h, gió nhẹ, lần phun trước 10 ngày) → hiển thị cách ly 7 ngày, thu sớm nhất 22/12.
3. **Ghi nhật ký tự động:** Xác nhận đã phun → màn 4.8 "Đã lưu: Phun AbaGreen · bắp cải L6", 7 ngày cách ly, ăn được từ 22/12; nhật ký 5.3 ghi nhận 07:42, 10 ml/bình × 2 bình, "AI đã kiểm tra: Phù hợp".
4. **Thông báo hết cách ly:** Prototype 22/12 07:00 "Bắp cải luống 6 đã hết thời gian cách ly" → chạm để kiểm tra (lưu ý thời điểm chính xác: nếu phun 15/12 07:30 phải 22/12 07:30 — mục 12.4).
5. **Kiểm tra trước thu hoạch:** Bắp cải luống 6 **An toàn** (đủ 7 ngày, không phun thêm, bón hữu cơ gần nhất, an toàn cho trẻ nhỏ/người cao tuổi, hướng dẫn rửa/ngâm 5 phút).
6. **Ghi nhận thu hoạch & thực đơn:** Ghi nhận bắp cải 6 kg → gợi ý món "Bắp cải xào tỏi" (10 phút, 80 kcal/đĩa nhỏ, nguyên liệu từ vườn 1/2, lưu ý cho bé 2 tuổi/bà 78 tuổi/người tiểu đường) — phần thực đơn thuộc R3.
7. **Song song:** Lịch chăm sóc vừa thêm việc "Bón NPK cho cà chua 07:00 ngày 16/12"; kiểm tra trước thu hoạch dưa leo → **Chưa nên** (còn 3 ngày cách ly, an toàn từ 18/12 17:30); chăn nuôi: chẩn đoán cầu trùng gà 86% → đọc nhãn/kiểm tra ToltraVet cho 30 gà thịt, tách 12 mái đẻ, 6 ml/6 lít × 2 ngày, ngưng 14 ngày (ngày an toàn tính đúng ở mục 12.4).

### 12.4 QA đối chiếu mock với nghiệp vụ & các điểm cần sửa

| #     | Vấn đề trong mock DS v2                                                           | Bằng chứng                                                                                                                                                                                                      | Cách chuẩn hóa / hành động                                                                                                                                                                                       | Mức                  |
| ----- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| QA-01 | Onboarding 5 bước vs định hướng nông hộ "3 câu hỏi"                               | Màn 2.5 có 5 bước; tài liệu nông hộ yêu cầu đơn giản hóa còn 3 câu, giọng nói                                                                                                                                   | Giữ 5 bước có "Bỏ qua"; 3 trường lõi (xã, cây/con, quy mô & ngày bắt đầu) đủ để cá nhân hóa; ghi rõ BR-OB-03/10                                                                                                  | Đã xử lý             |
| QA-02 | Bước 4 "Chi tiết từng loại" chỉ có trường cây                                     | Màn Khai báo chi tiết cây: Diện tích/Số gốc/Ngày gieo trồng/Giai đoạn; không có trường cho đàn/ao                                                                                                               | Bổ sung form điều kiện cho chăn nuôi (loài, mục đích, số con, ngày tuổi/ngày nhập, vắc-xin) và ao/bể (loại, diện tích, độ sâu, sục khí, lứa thả) trước khi build                                                 | Cao                  |
| QA-03 | Còn cấp hành chính "Quận/Huyện"                                                   | Màn Khai báo vị trí: Tỉnh/Thành phố, Quận/Huyện Đông Anh, Xã/Phường Uy Nỗ                                                                                                                                       | Bỏ dòng Quận/Huyện; chỉ Tỉnh/Xã; cập nhật vùng khí hậu từ config 2 cấp                                                                                                                                           | Cao                  |
| QA-04 | Mock có lợn trong khi phạm vi đang chờ chốt                                       | Chip bước 3, Sổ đàn Lợn thịt, Thuốc thú y, Giá lợn hơi 62.000, Chi phí cám lợn, cảnh báo dịch tả lợn châu Phi                                                                                                   | Chốt pháp lý + thú y; nếu chưa mở thì đánh dấu mock demo-only và ẩn khỏi danh sách chọn R1; mô hình dữ liệu đã tổng quát hóa sẵn                                                                                 | Cao (quyết định)     |
| QA-05 | Copy "Ao nuôi cá, tôm" vượt phạm vi                                               | Màn Bước 2 Loại hình sản xuất: "Ao nuôi cá, tôm — Ao, bể nuôi cá, tôm, ốc"                                                                                                                                      | Sửa thành "Ao, bể nuôi cá" (hoặc mở rộng phạm vi tôm nếu chốt — hiện ngoài phạm vi)                                                                                                                              | Trung bình           |
| QA-06 | Ngày an toàn bắp cải ở màn chẩn đoán lệch 1 ngày                                  | Màn 3.5: "Cách ly 7 ngày. Phun hôm nay → thu hoạch từ 23/12" trong khi mốc chung của mock là hôm nay 15/12 (4.7A: 15/12 phun → 22/12 ăn được)                                                                   | Sửa 23/12 → 22/12 (theo công thức event\_at + 7×24h); nếu hôm nay là 16/12 thì phải thống nhất ngày toàn bộ kịch bản                                                                                             | Trung bình (an toàn) |
| QA-07 | Ngày ngưng thuốc ToltraVet lệch 1 ngày                                            | Màn 8.2/8.3: liều cuối 16/12 17:00, ngưng 14 ngày nhưng ghi bán/giết thịt từ 31/12 17:00 và "còn 16 ngày" lúc 15/12 07:30                                                                                       | Theo quy ước exact timestamp: 30/12 17:00; còn 15 ngày 9 giờ 30 (hiển thị 15 ngày 9 giờ). Cập nhật mock 8.2, 8.3, 6.1, 6.3 (tránh ghi 31/12) hoặc ghi rõ quy ước ngày lịch khác biệt (không nên vì lệch với 6.2) | Cao (an toàn)        |
| QA-08 | Thông báo hết cách ly gửi trước thời điểm an toàn 30 phút                         | Màn "Thông báo hết cách ly": 22/12 07:00 "Đã đủ 7 ngày từ lần phun AbaGreen 15/12"; nếu phun 15/12 07:30, safe\_at = 22/12 07:30                                                                                | Gửi đúng `safe_at` hoặc sau đó trong khung thông báo (≥ 07:30); sửa copy thời gian trong mock                                                                                                                    | Trung bình (an toàn) |
| QA-09 | Điểm sức khỏe 82 không khớp trung bình cộng 6 thành phần (80,2)                   | Màn Báo cáo sức khỏe: 90/85/78/76/80/72 → 82; tài liệu cũ chưa nêu trọng số                                                                                                                                     | Chốt trọng số (ví dụ mục 10.7 cho 81,6→82) và ghi chú "có trọng số"; chốt công thức penalty từng thành phần                                                                                                      | Thấp/Trung bình      |
| QA-10 | Tổng tỷ trọng cơ cấu chi phí = 101%                                               | Màn 7.9: 68+11+7+6+4+4+1 = 101%                                                                                                                                                                                 | Dùng làm tròn phần dư lớn nhất hoặc hiển thị số thập phân; hoặc thêm ghi chú "làm tròn"                                                                                                                          | Thấp                 |
| QA-11 | Màn 5.1 Trang trại & Báo cáo/Bảng lĩnh vực dùng lẫn tên gọi cũ/mới                | DS lĩnh vực thống nhất "Trang trại" nhưng một số caption mock còn ghi "Khu vườn"                                                                                                                                | Rà soát toàn bộ copy theo bảng thuật ngữ 3.4; "Trang trại" thay "Khu vườn"                                                                                                                                       | Thấp                 |
| QA-12 | Đăng nhập Zalo/Google/Apple chưa có trong danh sách quyết định tài liệu           | Màn 2.3 Đăng nhập có OTP + Zalo/Google/Apple                                                                                                                                                                    | Chốt sản phẩm/pháp lý: OTP SĐT bắt buộc, kênh khác tùy chọn (không chặn R1)                                                                                                                                      | Trung bình           |
| QA-13 | Gói Plus & giới hạn 10 lượt AI/ngày, 5 trang trại, QR 3/tháng xuất hiện trên mock | Màn 7.11 Cá nhân; banner Plus                                                                                                                                                                                   | Đánh dấu prototype; chốt mô hình kinh doanh riêng, không đưa vào phạm vi R1                                                                                                                                      | Thấp (sản phẩm)      |
| QA-14 | Bước 5 mock có mục tiêu "Hữu cơ"                                                  | Màn Khai báo mục tiêu                                                                                                                                                                                           | Giữ mục tiêu nhưng ghi rõ chỉ là ưu tiên biện pháp sinh học, không phải chứng nhận                                                                                                                               | Thấp                 |
| QA-15 | Mức "Sắp hết" cách ly mâu thuẫn (≤ 2 ngày vs sắp hết)                             | Tài liệu cũ BR-PHI-02 nói còn ≤ 2 ngày; mock chỉ có các trạng thái đang cách ly/còn ngày                                                                                                                        | Chốt ngưỡng "Sắp hết" trong tham số (ví dụ ≤ 2 ngày) và thêm badge tương ứng nếu cần                                                                                                                             | Thấp                 |
| QA-16 | Mock chưa có luồng hội thoại tạo dữ liệu 0-text & thẻ xác nhận bản nháp           | Các màn 2.4–2.6, 3.1, 5.3, 5.4, màn 8.4 chỉ có form chat hỏi-đáp; chưa có trạng thái hỏi từng thông tin, chip “Để sau”, thẻ xác nhận nhóm bản ghi, nút nghe đọc thẻ, “Hoàn tác”, lỗi nghe/ồn, hàng đợi chờ mạng | Bổ sung bộ màn/trạng thái vào mock DS hoặc design spec riêng trước khi build R1; dùng lại token/component hiện có, không tạo hệ thống thiết kế mới                                                               | Cao (bổ sung)        |

**Mock làm tốt (giữ nguyên):** hệ token nhất quán, trạng thái đèn giao thông + icon, vòng đếm ngược, chip lọc lĩnh vực không dùng màu riêng lĩnh vực, thuật ngữ "Trang trại"/"Sổ đàn"/"Thu hoạch, xuất bán", màn 3.7 phân biệt rõ ảnh mờ/AI chưa chắc/mất mạng, kịch bản xuyên suốt từ chẩn đoán → kiểm tra → nhật ký → thông báo → thu hoạch → thực đơn, và các màn 8.x thể hiện đúng tinh thần VAC.

---

## 13. Yêu cầu phi chức năng, KPI, rủi ro & câu hỏi mở

### 13.1 Yêu cầu phi chức năng

| Nhóm                            | Yêu cầu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Khả dụng & accessibility        | Bám Design System v2 (Be Vietnam Pro, nền sáng/mint, viền mảnh thay bóng, nút bo tròn, trạng thái nền nhạt + icon + chữ); chữ tối thiểu 12 px, chế độ Chữ lớn ×1,15, tương phản cao; CTA chính 52 px, nút cặp 44 px; **giọng nói là cách nhập chính** cho nông hộ, có nghe đọc; ngôn ngữ bình dân, giải thích thuật ngữ; lối thoát danh bạ khuyến nông/thú y.                                                                                                                                                                                                                                                                                                                                               |
| Hội thoại & nhập liệu tối thiểu | **0 trường gõ tay bắt buộc** cho luồng cơ bản; hỏi 1 câu/lượt (tối đa 2–4 câu/lượt tạo cơ bản `[cần chốt]`), luôn có chip + “Để sau” + nghe đọc; phản hồi sau khi dừng nói mục tiêu p95 ≤ 2,5 giây và TTS bắt đầu ≤ 1 giây `[cần chốt]`; tiếng Việt đa giọng vùng miền + từ điển thuật ngữ nông nghiệp/tên địa phương; nghe không rõ → thử lại tối đa 2 lần rồi fallback chip/bàn phím/form; chạy trên Android cấu hình thấp/mạng yếu; không bắt buộc mic; ghi log phiên bản ASR/NLU/schema/prompt/rule pack; audio thô TTL ngắn, xóa được, không huấn luyện khi chưa đồng ý; hiểu câu nhiều ý, sửa slot, phủ định, mơ hồ; commit chỉ sau xác nhận + Validator; UI xác nhận đọc được bằng nghe đọc/chữ lớn. |
| Offline & mạng yếu              | Ghi nhật ký, xem lịch, xem cửa sổ an toàn, xem danh sách trang trại hoạt động offline; đồng bộ khi có mạng (hàng đợi có client\_id, chống trùng, xử lý xung đột theo event timestamp); ảnh chẩn đoán vào hàng đợi; nén ảnh trước khi tải lên.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Hiệu năng                       | App nhẹ cho Android cấu hình thấp; chẩn đoán ảnh mục tiêu phản hồi trong ≤ 10 giây (mock hiển thị "3–5 giây" cho bước đánh giá kiểm tra; chẩn đoán ảnh "khoảng 5 giây nữa" — chốt SLA theo hạ tầng); cache KB/vùng/ngưỡng đã duyệt; offline-first cho read.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| AI an toàn                      | Rule Engine quyết định kết luận an toàn; LLM chỉ diễn giải, không nâng mức; output filter chặn hoạt chất cấm/không có dữ liệu; log phiên bản mô hình + rule pack + KB + tham số cho mỗi kết luận; không dùng LLM sinh số liều/PHI.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Dữ liệu tham chiếu              | CSDL vật tư có nguồn, ngày cập nhật, phiên bản; cập nhật khi danh mục thuốc được phép thay đổi; vật tư bị loại → cảnh báo người dùng đang có trong kho/đã dùng gần đây; quy trình duyệt nội dung chuyên gia; rà soát định kỳ, hết hạn → Hết hiệu lực.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Quyền riêng tư & bảo mật        | Vị trí chỉ lưu mức cần thiết (tỉnh/xã + tọa độ làm tròn); QR mặc định ẩn PII/vị trí chính xác; cho phép xuất/xóa dữ liệu; phân quyền thành viên hộ; mã hóa dữ liệu nhạy cảm, log truy cập quản trị; không huấn luyện mô hình ngoài phạm vi cho phép khi chưa có đồng ý.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Pháp lý                         | Miễn trừ trách nhiệm rõ ở kết quả kiểm tra, kiểm tra trước thu hoạch/bán, hồ sơ QR, nội dung dinh dưỡng, chẩn đoán ảnh; điều khoản nêu AI chỉ tham khảo; trang QR ghi "do người trồng tự khai báo, chưa phải chứng nhận"; không tự gửi báo cáo dịch thay người dùng; không tuyên bố chữa bệnh; tuân thủ quy định thuốc BVTV/thú y/thủy sản và danh mục cấm.                                                                                                                                                                                                                                                                                                                                                 |
| Thông báo & đồng bộ             | Gom nhắc cùng ngày thành 1 thông báo buổi sáng; giờ yên lặng; ưu tiên cảnh báo an toàn (hết cách ly sau thời điểm an toàn, thời tiết nguy hiểm, nghi dịch); cảnh báo thiếu oxy gửi tối hôm trước; hỗ trợ thông báo đẩy + âm thanh rung ở kênh ưu tiên; email/Zalo/SMS nếu chốt.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Vận hành & kiểm toán            | Versioning rule pack/parameter/KB/model; append-only event log; backup/phục hồi; giám sát lỗi, độ trễ chẩn đoán, tỷ lệ câu hỏi không có dữ liệu; hỗ trợ rollback KB/rule pack; audit người duyệt nội dung.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Thiết bị & đa nền tảng          | Ưu tiên Android phổ thông; iOS hỗ trợ tương đương nếu nguồn lực cho phép; tiếng Việt là ngôn ngữ gốc; bàn phím/giọng nói/nút lớn; chế độ mạng yếu.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### 13.2 KPI hợp nhất

| Nhóm                            | Chỉ số & công thức (nếu có)                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kích hoạt                       | % người dùng nhận giá trị đầu tiên (1 câu trả lời AI/chẩn đoán/đọc nhãn/kiểm tra) trong phiên đầu; % khai báo hồ sơ tối thiểu (3 câu lõi) trong 7 ngày; tỷ lệ hoàn thành onboarding 5 bước; % hộ khai báo ≥ 1 đàn/ao và ≥ 2 lĩnh vực (VAC).                                                                                                                                                                                                                                                    |
| Độ phủ & chất lượng KB          | % câu hỏi trả lời được từ dữ liệu (`(a+b)/tổng`) theo vùng; số câu hỏi chưa có dữ liệu được xử lý/tuần; % câu trả lời bấm "Hữu ích"; % mục tri thức quá hạn rà soát; % chẩn đoán được đánh giá "Đúng".                                                                                                                                                                                                                                                                                         |
| Chuỗi an toàn                   | Số lần kiểm tra trước hành động/người dùng/tháng; % kiểm tra được ghi nhật ký; % thu hoạch/xuất bán có kiểm tra trước; % lần dùng thuốc thú y có kiểm tra trước; % lần xuất bán/giết mổ/thu cá có kiểm tra trước; số lần cờ "trứng/sữa không nên dùng" kích hoạt; % nhật ký ghi bằng giọng nói; % nhắc việc bấm "Đã làm".                                                                                                                                                                      |
| Phù hợp nông hộ                 | % câu hỏi bằng giọng nói; % lượt bấm nghe đọc; tỷ lệ hoàn thành onboarding 3 câu lõi; thời gian tạo nhật ký trung bình; tỷ lệ người dùng quay lại sau D7/D30 theo vùng.                                                                                                                                                                                                                                                                                                                        |
| Dịch bệnh & chăn nuôi           | Thời gian từ khi ghi triệu chứng đến khi bấm liên hệ thú y; số cảnh báo đỏ; số cảnh báo đỏ được xử lý/đóng; tỷ lệ hộ có đàn gà tiêm phòng đúng nhắc.                                                                                                                                                                                                                                                                                                                                           |
| Thủy sản                        | Số lần ghi/quan sát chỉ số nước/ao/tuần; % cảnh báo thiếu oxy được mở trước nửa đêm; tỷ lệ sống, FCR trung bình theo lứa (với người dùng ghi đủ dữ liệu).                                                                                                                                                                                                                                                                                                                                      |
| Nhập liệu tối thiểu & hội thoại | % dữ liệu tạo qua hội thoại có `T_text=0`; số câu hỏi trung bình `Q_asked` theo intent; thời gian tạo luống/cây/nhật ký cơ bản; tỷ lệ bản nháp được commit / bỏ dở; tỷ lệ phải sửa từng trường trên thẻ xác nhận (đặc biệt trường an toàn); phân bố `K_draft`; tỷ lệ ASR thất bại/lặp lại & tỷ lệ fallback sang chip/bàn phím; tỷ lệ chọn “Để sau”; latency p50/p95; số lỗi nghiêm trọng do dữ liệu hội thoại ghi sai trường an toàn không được Validator/xác nhận phát hiện (mục tiêu **0**). |
| Giá trị gia đình & thương mại   | Số lượt xem gợi ý thực đơn sau thu hoạch; số hồ sơ QR tạo/quét; tỷ lệ chuyển đổi dùng thử Plus (nếu có); chi phí hỗ trợ/người dùng; NPS.                                                                                                                                                                                                                                                                                                                                                       |

### 13.3 Rủi ro & giảm thiểu

| Rủi ro                                                           | Ảnh hưởng                                                       | Giảm thiểu                                                                                                                                                                                                      |
| ---------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI chẩn đoán sai → dùng thuốc sai                                | Hại cây/con, tồn dư, mất uy tín                                 | Ngưỡng tin cậy 3 dải; IPM ưu tiên không hóa chất; kiểm tra trước hành động bắt buộc trước phun/dùng thuốc; phản hồi Đúng/Sai; không đưa phác đồ hóa học dưới ngưỡng.                                            |
| CSDL vật tư thiếu/lỗi thời hoặc nguồn không rõ                   | Sai thời gian cách ly/ngưng thuốc → kết luận An toàn sai        | BR-PHI-02/BR-LV-09 (không rõ → không an toàn); nguồn chính thức + ngày cập nhật; quy trình duyệt/rà soát; tự vô hiệu khi thuốc bị loại; cảnh báo người dùng đã dùng.                                            |
| Nhật ký tự khai không đầy đủ/không có giờ                        | Đánh giá trước thu hoạch sai                                    | Nhật ký tự sinh 1 chạm/giọng nói; mức đầy đủ dữ liệu K; mặc định cuối ngày; ngưỡng K\_full; hiển thị cảnh báo; khuyến khích bật thông báo/offline.                                                              |
| Lệch 1 ngày do quy ước thời gian (như mock 12.4)                 | Người dùng ăn/bán quá sớm                                       | Một quy ước duy nhất `event_at + N×24h`; test vector; QA mock trước release; hiển thị ngày giờ rõ; không gửi thông báo sớm; giới hạn chạy kiểm thử tự động cho công thức thời gian.                             |
| Trang QR bị hiểu là chứng nhận                                   | Rủi ro pháp lý, gây hiểu nhầm người mua                         | BR-TR-03; không biểu tượng/ngôn từ giống chứng nhận; disclaimer rõ; snapshot/version; kiểm duyệt nội dung.                                                                                                      |
| Người dùng bỏ app sau vài ngày                                   | Không có dữ liệu cho chuỗi an toàn                              | "Dùng ngay" có giá trị tức thì; nhắc việc hữu ích; thông báo ngày ăn/bán được (khoảnh khắc giá trị); giọng nói/1 chạm; offline.                                                                                 |
| Nội dung dinh dưỡng thực đơn bị hiểu là lời khuyên y tế          | Pháp lý                                                         | BR-NU-02; ghi "giá trị ước tính, tham khảo"; kiểm duyệt; lưu ý bệnh nền hỏi bác sĩ; không đưa nội dung vào thực đơn khi chưa qua kiểm duyệt.                                                                    |
| Tư vấn thuốc thú y/kháng sinh sai                                | Tồn dư, kháng kháng sinh, chết đàn, rủi ro pháp lý              | BR-LV-05; Rule Engine quyết định; khuyến nghị thú y; ghi log; không gợi ý kháng sinh phòng bệnh; cần chốt pháp lý mức nêu tên thuốc.                                                                            |
| Phát hiện dịch muộn hoặc app "giữ chân" thay vì đẩy sang thú y   | Lây lan dịch, ảnh hưởng sức khỏe cộng đồng                      | BR-LV-04, BR-LV-12: cảnh báo đỏ dẫn thẳng tới thú y, không phác đồ; danh bạ thú y ưu tiên; không thu tiền dịch vụ thú y trong luồng khẩn.                                                                       |
| Chẩn đoán ảnh động vật kém chính xác hơn cây                     | Chẩn đoán sai                                                   | Bắt buộc bộ câu hỏi triệu chứng; luôn hiển thị độ tin cậy + khả năng khác; ưu tiên biện pháp an toàn; không phác đồ dưới ngưỡng; đánh giá Đúng/Sai.                                                             |
| Người dùng không đo nước ao                                      | Cảnh báo thủy sản thiếu dữ liệu                                 | Dựa vào thời tiết + quan sát hành vi; đọc que test bằng ảnh (R3); không bắt đo; câu hỏi quan sát đơn giản.                                                                                                      |
| Liều tính sai do số con/thể tích/trọng lượng sai hoặc dữ liệu cũ | Ngộ độc hoặc không hiệu quả                                     | Hiển thị công thức + bước kiểm tra; cảnh báo khi số con/trọng lượng/thể tích ước tính hoặc lệch nhật ký (BR-LV-14/15, BR-AQ-01, BR-DC-02); nhập liều hiển thị cảnh báo quá/thiếu.                               |
| Trứng/sữa trong thời gian ngưng thuốc vẫn được ăn                | Tồn dư kháng sinh trong bữa ăn gia đình                         | BR-LV-07: gắn cờ tự động khi ghi thu trứng/sữa; không đưa vào thực đơn; cảnh báo nhóm nhạy cảm.                                                                                                                 |
| Mở rộng phạm vi quá nhanh (lợn, tôm, QR, cộng đồng, IoT)         | Chậm ra mắt, chất lượng lĩnh vực thấp, lệch pháp lý             | Phân kỳ R1/R2/R3; giới hạn loài; backoffice + chuyên gia duyệt trước khi mở; dùng mock làm tham chiếu chứ không phải cam kết phạm vi R1.                                                                        |
| Mock và tài liệu lệch nhau khi build                             | Xây sai luồng/an toàn                                           | Dùng tài liệu này làm nguồn nghiệp vụ chuẩn; xử lý các mục QA 12.4 (hiện 16 mục) trước khi bàn giao dev; design QA checklist.                                                                                   |
| Dữ liệu vùng/vị trí không đủ                                     | Tư vấn sai địa phương, hiển thị nội dung trống                  | Priorities `xã → tỉnh → vùng → toàn quốc`; `REGION_COVERAGE`; ẩn tính năng chưa có dữ liệu; thí điểm theo vùng; ghi rõ cấp dữ liệu trong câu trả lời.                                                           |
| Phụ thuộc LLM/chi phí AI                                         | Chi phí, chất lượng trả lời không kiểm soát, bịa nguồn          | Rule Engine + KB có cấu trúc cho phần an toàn; AI chỉ diễn giải/tóm tắt; cache câu trả lời phổ biến theo ngữ cảnh; giới hạn lượt theo gói (nếu chốt); đánh giá chất lượng định kỳ.                              |
| ASR/NLU nghe hoặc trích sai số đo, ngày, tên cây/thuốc           | Dữ liệu sai → nhắc sai, tính liều/cách ly sai, mất niềm tin     | Dictionary + chip ứng viên; Validator + thẻ xác nhận; slot an toàn không tự điền và bắt buộc nhãn/kiểm tra; thử lại tối đa 2 lần rồi fallback; bộ test giọng vùng/ồn; không cho LLM ghi DB trực tiếp.           |
| Hỏi quá nhiều/nhắc lại làm nông dân bỏ ngang                     | Người dùng không hoàn tất khai báo, thiếu dữ liệu chuỗi an toàn | Một câu/lượt, `Q_max`, “Để sau” luôn có, không hỏi lại điều đã biết, ưu tiên `score_ask`; commit nhanh phần chắc chắn + giá trị ngay (lịch/nhắc); thử nghiệm người dùng thật và theo dõi `Q_asked`/tỷ lệ bỏ dở. |
| AI tự suy diễn hoặc làm theo chỉ dẫn độc hại trong câu nói       | Bịa loài/thuốc/liều, ghi dữ liệu sai, vượt quyền                | P12/BR-CV-03, BR-CV-07, BR-CV-11; LLM chỉ xuất JSON theo schema, không gọi DB; validator + whitelist intent; slot an toàn cần bằng chứng/nhãn; chặn prompt injection/red-team; mọi commit qua xác nhận.         |
| Ghi trùng do nói nhiều lần / đồng bộ lại sau mất mạng            | Nhiều luống/cây/nhật ký trùng, báo cáo sai                      | Khớp thực thể trước khi tạo (`BR-CV-09`), hỏi “hiện có hay mới?”; lưu đúng một lần khi bấm lại/đồng bộ lại; có test kiểm chứng (chi tiết kỹ thuật tại `docs/ke-hoach-ky-thuat.md` §3.8).                        |
| Voice offline bị hiểu nhầm là đã lưu                             | Người dùng tưởng đã ghi dữ liệu, thực tế mới chờ chuyển lời     | Trạng thái “chờ mạng/chờ xác nhận” rõ ràng; không commit voice chưa chuyển lời; thông báo khi xử lý xong; fallback chip nhật ký nhanh offline.                                                                  |
| Pháp lý dữ liệu/giấy phép nguồn                                  | Không được phép dùng KB, rủi ro khiếu nại                       | `DATA_SOURCE` lưu hợp đồng/giấy phép; chỉ duyệt KB có nguồn hợp lệ; audit; quy trình khiếu nại; bảo vệ dữ liệu cá nhân theo quy định.                                                                           |

### 13.4 Câu hỏi mở cần chốt (ưu tiên từ trên xuống)

1. **Vùng thí điểm đầu tiên** (tỉnh/xã) và bộ dữ liệu vùng tương ứng? Mọi thứ vận hành (thời vụ, đơn vị, tên gọi, quy trình) phụ thuộc quyết định này.
2. **Nguồn dữ liệu & giấy phép:** đã có hợp tác với khuyến nông, viện nghiên cứu, nhà sản xuất, đơn vị thời tiết/giá chưa? Dữ liệu dạng nào? Ai sở hữu, ai cập nhật, có được dùng cho AI không? Ai chịu trách nhiệm pháp lý nội dung?
3. **Đội chuyên gia duyệt** (nông học, thú y, thủy sản) nội bộ hay thuê ngoài, bao nhiêu người? Ngưỡng nào (mưa/gió/nhiệt độ, tỷ lệ chết, nồng độ nước, trọng số điểm sức khỏe, `T_high/T_low`, buffer nhóm nhạy cảm) sẽ do ai ký?
4. **Lợn có đưa vào phạm vi không** (mock đã có UI)? Nếu có: nhóm B mở khi nào, điều kiện pháp lý/chăn nuôi nông hộ, phác đồ/cảnh báo dịch, ai chịu trách nhiệm?
5. **Tôm & thủy sản khác:** xác nhận ngoài phạm vi và sửa copy mock "Ao nuôi cá, tôm" → "Ao, bể nuôi cá" (hay mở rộng nếu có dữ liệu + chuyên gia).
6. **Mức độ AI được nêu tên thuốc thú y/kháng sinh** cho vật nuôi: chỉ hướng dẫn chăm sóc + chuyển thú y, hay được nêu tên thuốc theo nhãn sau kiểm tra? Cần chuyên gia thú y + pháp chế xác nhận.
7. **Quy ước thời gian an toàn** chốt `event_at + N×24h` (khuyến nghị) hay ngày lịch? Đồng thời giao owner sửa các màn mock lệch 1 ngày (QA-06/07/08) và bổ sung test vector 10.9.
8. **Onboarding & tài khoản:** giữ wizard 5 bước mock + "Bỏ qua" + 3 câu lõi đúng chưa? Có làm đăng nhập Zalo/Google/Apple ở R1 không? Có cần nhiều trang trại/thành viên hộ cùng ghi nhật ký ở R1 không? (mock Plus 5 trang trại/Chú Hùng là gợi ý).
9. **Nhắc việc qua Zalo/SMS:** có làm không (chi phí, đăng ký Zalo OA)? Thời điểm mở?
10. **Mô hình kinh doanh & gói Plus:** freemium (giới hạn lượt chẩn đoán/kiểm tra/tháng, số trang trại, QR…) hay trả phí? Con số mock 49.000 đ/tháng/10 lượt AI/ngày/5 trang trại/QR 3 tháng có phải định hướng không? Ảnh hưởng tính trung lập gợi ý vật tư và phạm vi R1.
11. **Thực đơn, sức khỏe & dinh dưỡng:** xác nhận hoãn đến R3 (mock đã có màn đầy đủ), hay mở sớm hơn để giữ chân? Nếu mở sớm cần chuyên gia dinh dưỡng duyệt và disclaimer y tế.
12. **Hồ sơ nguồn gốc QR & cộng đồng:** giữ R3? Có cần điều khoản pháp lý/chứng nhận riêng cho QR và kiểm duyệt cộng đồng trước khi mở không?
13. **Cảm biến IoT/que test ảnh & aquaponics:** có kế hoạch hợp tác phần cứng/đối tác không hay chỉ nhập tay/ảnh ở các pha sau?
14. **Mock ownership & đồng bộ:** ai chịu trách nhiệm cập nhật mock DS v2 sau khi chốt QA 12.4? Cần đưa bảng QA vào acceptance checklist của sprint thiết kế/implement.
15. **Ngưỡng & giới hạn hội thoại:** chốt ngưỡng tin cậy/hỏi lại, giới hạn câu hỏi mỗi lượt, số lần thử nghe lại, thời hạn phiên/bản nháp/bản ghi âm và trọng số ưu tiên câu hỏi (đề xuất tại `docs/ke-hoach-ky-thuat.md` §2.6). Mọi lần lưu đều cần thẻ xác nhận, hay chỉ bắt buộc với thông tin mới/ước tính/an toàn? Xác nhận bằng giọng nói có cần nghe đọc thẻ xác nhận trước không (khuyến nghị: có)?
16. **ASR/TTS & nhà cung cấp:** dùng cloud API tiếng Việt hay on-device, nhà cung cấp nào; hỗ trợ giọng vùng miền/tiếng ồn ở mức nào; có cần xử lý offline không; latency/chi phí/giới hạn dữ liệu ra nước ngoài; audio có được giữ để đánh giá mô hình không và bao lâu? Cần chính sách đồng ý/xóa rõ.
17. **Thông tin tối thiểu & chính sách mặc định cho R1:** có hỏi giống cho mọi cây hay chỉ loại có quy trình khác nhau? Diện tích/số gốc có bắt buộc để tạo lịch chăm sóc cơ bản? “1 luống cải” có tạo khu vực với diện tích trống không? Có cho lưu loài “chưa có quy trình” không, hay chỉ giữ nháp?
18. **Kênh & vận hành nội dung hội thoại:** ai duyệt câu hỏi mẫu/chip/từ điển alias (biên tập viên vs chuyên gia)? Có cần nhập câu hỏi từ Zalo/voice message/ghi âm sẵn không? Xử lý giọng địa phương chưa có trong từ điển thế nào? Có hỗ trợ nhập bằng bàn phím cho người chăm sóc hộ (con cháu) không?
19. **Dữ liệu huấn luyện/hiệu chỉnh:** transcript + audio (nếu có đồng ý) có được dùng để hiệu chỉnh mô hình/học câu hỏi gợi ý không? Ai sở hữu, lưu bao lâu, quy trình xóa, ai được truy cập? Điều khoản này phải thống nhất với quyền riêng tư và điều kiện nhà cung cấp ASR/LLM.

---

> **Tài liệu kỹ thuật tách riêng:** mô hình dữ liệu kỹ thuật & kiểm toán, thuật toán/tham số hội thoại 0-text, kiến trúc, hợp đồng API/schema, state machine, NLP/LLM, lưu trữ/offline, stack, lộ trình kiểm thử và quyết định kỹ thuật: xem `docs/ke-hoach-ky-thuat.md`.
