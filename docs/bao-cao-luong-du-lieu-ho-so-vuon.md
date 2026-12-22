# Báo cáo: luồng dữ liệu hồ sơ vườn, từ khai báo đến đánh giá chất lượng

Ngày: 22/12/2026. Phạm vi: khai báo bằng giọng nói/chữ, lịch chăm sóc, nhật ký, thu hoạch, trang `/farm`.

## 1. Luồng khép kín

```mermaid
flowchart TD
  A[Người dùng nói hoặc gõ] --> B[AI tách ý]
  B --> C[Luật kiểm tra lại: diện tích, ngày, số lượng, loài]
  C --> D{Đủ dữ liệu?}
  D -- Thiếu --> E[Hỏi lại] --> C
  D -- Đủ --> F[Thẻ xác nhận]
  F -- Đồng ý --> G[(Lưu trong một giao dịch)]
  G --> H[Vườn, nơi trồng, cây/con]
  G --> I[Nhật ký EventLog]
  H --> J[Mời tạo lịch từ quy trình đã duyệt]
  J --> K[Việc hằng ngày: Trang chủ và /farm]
  K -- "đã tưới" --> I
  I -- Đóng đúng việc --> K
  I --> L[Kiểm tra cách ly]
  L --> M[Thu hoạch: kg, chất lượng, mục đích]
  M --> N[Tổng kg, kg/m², chất lượng, an toàn từng đợt]
  M -- Thu hết --> O[Kết thúc vụ, dừng lịch]
```

AI chỉ đề xuất. Không có gì được lưu trước khi người dùng xác nhận.

## 2. Quy tắc tính

| Dữ liệu                     | Cách tính                                                               | Khi thiếu dữ liệu                              |
| --------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------- |
| Số ngày tuổi                | Hôm nay trừ ngày trồng, theo giờ Việt Nam                               | Không hiện                                     |
| Giai đoạn, ngày dự kiến thu | Ngày trồng + mốc của quy trình đã duyệt, luôn ghi "Ước tính"            | Chỉ hiện số ngày                               |
| Đóng việc trong lịch        | Cùng cây, cùng loại việc, đã đến hạn. Một việc: tự nối. Nhiều việc: hỏi | Vẫn lưu nhật ký                                |
| Đóng việc thu hoạch         | Chỉ khi thu sớm không quá 7 ngày; hái sớm hơn thì việc vẫn mở           | Vẫn lưu nhật ký                                |
| Tổng sản lượng              | Cộng theo từng đơn vị, không đổi "bó" sang kg                           | Ghi "chưa có số lượng"                         |
| Năng suất                   | Tổng kg chia diện tích nơi trồng                                        | Không hiện                                     |
| Chất lượng                  | Người dùng tự chấm 5 mức                                                | Được bỏ qua                                    |
| An toàn từng đợt            | Đã qua cách ly / Chưa đủ dữ liệu / Thu khi chưa hết cách ly             | "Chưa đủ dữ liệu", không bao giờ ghi "an toàn" |

Đợt đã thu khi chưa hết cách ly vẫn được lưu vì đó là việc đã xảy ra, kèm cảnh báo trước khi lưu và nhãn đỏ trên hồ sơ.

Bảng `CareTask` có thêm cột `stage` (giai đoạn). Thu hoạch nằm trong `EventLog`, kết quả kiểm tra nằm trong `SafetyCheck`.

## 3. Ba bước đã làm

1. **Công việc hằng ngày:** nói "đã tưới rau cải" thì đóng đúng việc. Lưu cây xong có nút tạo lịch. `/farm` hiện việc của mọi cây.
2. **Thu hoạch:** ghi bằng lời hoặc form; "hái hết" thì kết thúc vụ và dừng lịch.
3. **Giai đoạn phát triển:** thanh giai đoạn và ngày dự kiến thu, ghi rõ là ước tính.

Kết quả chạy với AI thật: trồng 20 m² cải ngọt, tạo lịch 9 việc, tưới (đóng 1 việc), hái 5 + ~2 + 3 kg. Hồ sơ hiện ~10 kg, 0,5 kg/m², Tốt 1, Khá 2, cây chuyển sang đã thu hoạch, lịch dừng.

## 4. Đối chiếu 4 luồng mong muốn của màn hình AI

Kiểm tra bằng AI thật trên môi trường thử riêng.

| Luồng               | Bước                                                              | Kết quả                                                                                                                                   |
| ------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Khai báo         | Ghi vườn, diện tích, mục đích và **mọi** cây trong câu            | Đúng. 100 m² là của vườn, không gán cho từng cây                                                                                          |
|                     | Hỏi địa chỉ, đất, phân/thuốc đã dùng, ngày dự kiến                | Đúng. Có hỏi thêm tên vườn; "Chưa biết" ngày thì tạm để sau 7 ngày và ghi rõ trên thẻ                                                     |
|                     | Cây dự định trồng                                                 | Đúng. Lưu với ngày bắt đầu ở tương lai, không ghi nhật ký gieo trồng. Khi trồng thật ở nơi đó thì cập nhật cây này, không tạo cây thứ hai |
|                     | Bổ sung trên thẻ xác nhận                                         | Thêm được đất, nước, mục đích, phân/thuốc đã dùng, ngày dự kiến                                                                           |
| 2. Tư vấn trồng     | Chuẩn bị đất, gieo trồng, thời vụ theo vườn đã khai               | Đúng, có nguồn. Câu trả lời dùng diện tích, loại đất, thời tiết                                                                           |
|                     | Kế hoạch theo giai đoạn                                           | Đúng. Cây đã khai và chưa có lịch thì kèm luôn đề xuất lịch; chưa khai thì hướng dẫn cách khai                                            |
| 3. Lịch nhắc        | Ngày gieo, độ ẩm đất (sau 3 ngày), nảy mầm (sau 7 ngày), chăm sóc | Đúng với rau cải và rau muống                                                                                                             |
|                     | Chọn ngày bắt đầu                                                 | Sửa được trên thẻ, mọi việc dời theo. Cây đã trồng thì không dời được                                                                     |
|                     | Trang chủ, thông báo                                              | Trang chủ có Quá hạn, Hôm nay, Ngày mai. Thông báo trong ứng dụng chờ đến giờ của việc                                                    |
| 4. Hỏi đáp, an toàn | "Phun hôm qua, bao giờ thu hoạch?", "Còn mấy ngày cách ly?"       | Đúng. Nhiều cây thì hỏi cây nào; chưa có nhật ký phun thì có nút ghi ngay                                                                 |
|                     | "Phân/thuốc này có phù hợp không?"                                | Đúng. Hỏi tên khi chưa nêu; sản phẩm ngoài danh mục đã duyệt thì nói rõ và chỉ đưa thông tin tham khảo                                    |
|                     | "Có đạt VietGAP không?"                                           | Đúng. Trả lời theo bảng tiêu chí nội bộ: đã có gì, thiếu gì; không phải chứng nhận                                                        |
|                     | "Rau có bị bệnh này không?"                                       | Đúng: xin mô tả dấu hiệu, không kết luận bừa                                                                                              |

Các lỗi nhỏ đã sửa khi đối chiếu:

- "rau cải" không khớp với luống Cải ngọt duy nhất.
- "Chưa dùng thuốc gì" bị chặn nhầm như câu xin kê thuốc.
- "Dự kiến trồng tuần sau" bị lấy làm tên vườn.
- Mất thông tin đất, phân bón, ngày dự kiến khi trả lời lệch câu hỏi.
- Gợi ý chọn cây hiện cả "Bồ câu", "Ngựa".
- Mã nội bộ `farmName`, `family_food` lộ ra câu trả lời.

## 5. Giới hạn

- Không dự đoán sản lượng.
- Chưa có ảnh cho đợt thu hoạch.
- Giai đoạn chỉ có với loài đã có quy trình được duyệt.
- Tạo lịch cho cây trồng từ lâu thì các việc đã qua hạn vẫn nằm trong lịch.
- Nút thu hoạch ở Trang chủ vẫn đòi đủ dữ liệu an toàn; ghi bằng lời hoặc form ở `/farm` thì cho lưu kèm cảnh báo.
- Loại đất và phân/thuốc đã dùng chỉ được ghi chú vào việc gieo trồng, bón phân; chưa làm thay đổi ngày hay số lượng việc.
- Danh mục đã duyệt chưa có loại phân bón nào.
- Chưa có thông báo đẩy khi đóng ứng dụng (Web Push).
