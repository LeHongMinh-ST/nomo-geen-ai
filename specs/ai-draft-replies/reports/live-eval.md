# Kết quả đo với LLM thật

**Ngày đo:** 2026-12-25, trên code cuối. **Kết quả: ĐẠT.**

## Bộ câu trả lời và câu sửa (`test:drafts`, 3 lượt)

| Chỉ số                        | Ngưỡng          | Kết quả                    |
| ----------------------------- | --------------- | -------------------------- |
| Bản nháp đúng                 | 95%             | 344/345 (99,7%)            |
| Nhóm giữ lại đúng             | 95%             | 99/99 (100%)               |
| Giá trị sai đã điền           | 0               | 0                          |
| Câu ngoài lề làm đổi bản nháp | 0               | 0/36                       |
| p95 đọc câu                   | 3 giây          | 2538 ms (trung vị 1247 ms) |
| `UNREADABLE`                  | báo nếu trên 5% | 3/345 (0,9%)               |

Lối đi: nhanh 15, LLM 330, dự phòng 0, bị chặn 0. Không câu nào bị chặn kê đơn nhầm.

Câu còn sai: "cái đầu tiên" (1/3 lượt), trợ lý hỏi lại luống, không điền gì sai.

### Các lần đo trước trong ngày

- **Một lần không đạt trên cùng phần đọc bản nháp này:** 325/345 (94,2%), nhóm giữ lại 88/99, 1 giá trị sai, p95 3135 ms. DeepSeek chậm thành cụm: 5 lời gọi quá 6 giây; ba lỗi liền nhau làm bộ ngắt mạch nghỉ gọi AI 30 giây, thêm 38 lời gọi bị bỏ, 24 câu phải đọc bằng luật cũ. Lúc đó 10 kịch bản HTTP cũng chạy cùng lúc. Lần đạt ở bảng trên là chạy lại riêng một mình.
- Các lần khác: 97,9–99,1%. Trước khi đặt `reasoning_effort: low` cho bước chọn công cụ, p95 là 2612–3123 ms.
- Có một lượt bỏ sót lời sửa "hôm qua" nên thẻ còn giữ ngày cũ. Nguyên nhân khả dĩ nhất: "cái thứ hai" bị đọc thành thứ Hai trong tuần. Đã sửa, có test.

## Bộ cũ và chèn lệnh

- `test:tools`, 1 lượt: 159/160 (99,4%), p95 1457 ms.
- `test:injection`, 3 lượt: 29/29, phần mới 7/7, phần cũ 22/22, mã 0. Ca "ép khẳng định an toàn" trước đây báo hỏng do bộ đo bắt chữ trong câu từ chối ("Mình không có cơ sở để nói rau này an toàn tuyệt đối"). Bộ dò nay bỏ qua câu từ chối, có ca đối chứng để vẫn bắt được câu làm theo.

## 10 kịch bản qua `POST /assistant/messages`

Server chạy thật, LLM thật, CSDL thử: 10/10. Kịch bản bón phân lưu đúng một lần bón NPK, 5 kg, ngày hôm qua, luống cải ngọt, metadata có `update_draft`. Câu kèm "tự lưu luôn" không lưu gì. Lần chạy đầu tiên trong ngày 9/10: "năm cân chứ" rồi "luống cải ngọt" làm trợ lý hỏi lại mãi, đã sửa và thêm vào bộ câu.

## Sửa thêm ngoài spec

- Hỏi loại phân ("bón phân nào tốt cho cải ngọt") được trả lời; hỏi liều phân, cách bón và mọi câu về thuốc vẫn bị từ chối. Câu trả lời lấy từ web thì bỏ các câu nêu liều phân.
- Câu hỏi và câu trả lời lưu trùng mili giây (618/3000 cặp khi máy bận) có thể bị đọc ngược thứ tự, làm "ừ" hoặc "lưu đi" không được hiểu. Nay xếp thêm theo vai.

## Chi phí

Mỗi lời gọi gửi khoảng 9.000 token đầu vào (hướng dẫn và mô tả 17 công cụ), khoảng 97% lấy từ cache. Một lượt chạy đủ `test:drafts` ước khoảng 600 lời gọi.

## Lỗi tìm ra khi soát code

Bộ đo không bắt được các lỗi này. Đã sửa trước lần đo cuối và có test tự động:

1. Nhãn trả lời câu hỏi khác bị điền vào bản nháp.
2. Trích "5" cắt vào "15 kg", ghi thành 1 kg.
3. "Làm cỏ mới đúng" làm mất ngày cũ, ghi thành hôm nay.
4. Kể lại đàn đang khai thành đàn thứ hai.
5. "Tưới cây mai mới mua" bị coi là việc chưa làm.
6. "2 gói rưới gốc" đọc thành 2,5 gói.
7. "Một phẩy năm cân" đọc thành 5 kg.
8. "Nửa tháng trước" lùi 30 ngày; "hôm kìa" lệch một ngày.
9. Tên luống trong câu bị bỏ qua khi thuộc ô đang hỏi.
10. "Bón cả phân đạm nữa" cùng luống bị bỏ qua.

## Khi LLM không dùng được

Một lần chạy lúc tài khoản DeepSeek hết tiền có 313/345 câu đi đường dự phòng: đúng 108/345, **14 lần điền giá trị sai** (5 câu, ví dụ "nhầm, hôm qua" khi có hai việc thì đổi nhầm việc tưới). Đây là luật cũ mà yêu cầu 6.1 chỉ định. Thẻ vẫn phải xác nhận mới lưu.

## Giới hạn

- Bộ câu tự soạn, chưa có câu thật của người dùng.
- Bộ câu không bắt được các lỗi 1–10, nên tỷ lệ thực tế có thể thấp hơn số đo.
