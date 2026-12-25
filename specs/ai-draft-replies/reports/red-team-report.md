# Red Team Review — 2026-12-25

Ba người soi độc lập: giả định, sự cố vận hành, bảo mật. 30 góp ý, gộp trùng và tách ý còn 27.

**Findings:** 27 (25 accepted, 2 rejected)  
**Severity breakdown:** 5 Critical, 15 High, 7 Medium

Cột "Đối chiếu": "chạy lại" là người viết spec tự chạy hàm thật và thấy lỗi; "đọc code" là đã đọc đúng đoạn code nhưng chưa tái hiện; "đo LLM" là cách sửa đã được đo với LLM thật.

| #   | Finding                                                                                               | Severity | Người soi         | Đối chiếu        | Applied To                                                                       |
| --- | ----------------------------------------------------------------------------------------------------- | -------- | ----------------- | ---------------- | -------------------------------------------------------------------------------- |
| 1   | Xoá ô rồi gọi lại hàm điền không đọc được ngày tưới, ngày thu hoạch, loại việc, số cây, đất, mục đích | Critical | Giả định, Sự cố   | chạy lại         | `design.md` bảng ô thông tin; R2-01: đặt thẳng bằng bộ đọc nhỏ                   |
| 2   | Đọc `said` trước `option` biến "cái thứ hai" thành ngày thứ Hai                                       | Critical | Giả định, Sự cố   | chạy lại         | `requirements.md` 1.4; `design.md` thứ tự đọc; R2-01                             |
| 3   | Sửa luống phun rồi hỏi thu hoạch cùng câu lọt chốt lần phun chưa lưu                                  | Critical | Bảo mật           | đọc code         | `requirements.md` 4.10; `design.md` Nhiều công cụ; R3-02                         |
| 4   | Sửa "tưới" thành "phun" làm mất lần phun                                                              | Critical | Bảo mật, Sự cố    | đọc code, đo LLM | `requirements.md` 2.7; hành động `DROP`; R1-01, R3-01                            |
| 5   | Kể thêm việc cùng loại bị mất; việc mới làm bẩn việc cũ                                               | Critical | Giả định, Sự cố   | đọc code         | `requirements.md` 3.2; `design.md` Áp dụng; R3-01                                |
| 6   | Ngày tới bị lùi về năm ngoái, chốt "chưa làm" không chạy                                              | High     | Cả ba             | chạy lại         | `requirements.md` 4.5; R4-01; R2-01                                              |
| 7   | Lối nhanh nuốt câu hỏi: "không biết mai có mưa không nhỉ" thành để sau                                | High     | Giả định          | chạy lại         | `requirements.md` 5.2; `design.md` Lối nhanh; R3-02                              |
| 8   | Sau câu hỏi xen ngang, bản nháp không còn được coi là đang mở                                         | High     | Giả định, Sự cố   | chạy lại         | Thuật ngữ và 3.4 trong `requirements.md`; `design.md` Canonical Contracts; R3-02 |
| 9   | Đổi nơi dùng thuốc nhưng giữ loại nông sản cũ                                                         | High     | Cả ba             | đọc code         | `requirements.md` 4.8; R4-01                                                     |
| 10  | Đoạn bị phủ định hoặc cắt giữa số vẫn qua bước kiểm nguyên văn                                        | High     | Bảo mật           | chạy lại         | `requirements.md` 4.2; `design.md` Kiểm một thay đổi; R1-01                      |
| 11  | LLM chọn nhãn thuốc khác với tên người dùng nói                                                       | High     | Bảo mật           | đọc code         | `requirements.md` 4.4; `design.md` thứ tự đọc; R2-01                             |
| 12  | Câu xác nhận không đọc số lượng                                                                       | High     | Bảo mật, Sự cố    | chạy lại         | `requirements.md` 4.9; R4-01                                                     |
| 13  | Vừa trả lời vừa sửa thì bản nháp không được đọc lại nhưng vẫn lưu được                                | High     | Sự cố             | đọc code         | `requirements.md` 2.6; `design.md` Nhiều công cụ; R3-02                          |
| 14  | "Ừ" sau câu sửa hỏng lưu giá trị cũ                                                                   | High     | Bảo mật, Sự cố    | đọc code         | `requirements.md` 2.8; R4-01, R3-02                                              |
| 15  | Sửa ngày không rõ việc dời luôn ngày phun                                                             | High     | Bảo mật           | đọc spec, đo LLM | `requirements.md` 2.3, 2.4; `design.md` Áp dụng bước 3; R2-01                    |
| 16  | Chưa định nghĩa "việc" khi một lần trồng gồm nhiều bản ghi                                            | High     | Giả định          | đọc code         | Thuật ngữ; `draftItems` trong `design.md`; R1-01                                 |
| 17  | Thay đổi đang chờ sau "việc nào?" không có chỗ lưu                                                    | High     | Cả ba             | đọc code, đo LLM | `design.md` mục "Bạn muốn sửa việc nào?": ghép câu, không lưu thay đổi; R3-02    |
| 18  | `update_draft` bị vứt khi cùng lượt có câu "mai mới làm"                                              | High     | Sự cố             | đọc code, đo LLM | `design.md` Nhiều công cụ; R3-02                                                 |
| 19  | Hết lượt AI thì ghi câu hỏi thành dữ liệu                                                             | High     | Sự cố             | đọc code         | `requirements.md` 6.2; R3-02                                                     |
| 20  | Bộ đo không đi qua phần dễ hỏng nhất, bộ chèn lệnh không thử bước lập kế hoạch                        | High     | Giả định, Bảo mật | đọc code         | `requirements.md` 7.2, 7.5; R7-01                                                |
| 21  | Bản nháp được lưu trong lúc chờ LLM thì sinh phiên mới                                                | Medium   | Sự cố             | đọc code         | `requirements.md` 4.11; R3-01                                                    |
| 22  | Một thay đổi sai định dạng làm hỏng cả lượt                                                           | Medium   | Sự cố             | đọc code         | `requirements.md` 6.5; R1-01                                                     |
| 23  | Lối `fixing` và kiểm vượt quyền chạy sai thứ tự chặn                                                  | Medium   | Bảo mật           | đọc code         | `requirements.md` 4.7; R4-01                                                     |
| 24  | 6.3 nói không gửi giá trị nào, nhưng câu trợ lý vừa nói có giá trị                                    | Medium   | Bảo mật           | đọc code         | `requirements.md` 6.3; `design.md` Security                                      |
| 25  | Bảng hợp đồng nhắc task không tồn tại                                                                 | Medium   | Giả định          | đọc spec         | `design.md` Canonical Contracts                                                  |

## Không áp dụng

| Finding                                                      | Severity | Lý do                                                                                    |
| ------------------------------------------------------------ | -------- | ---------------------------------------------------------------------------------------- |
| Hai lượt ghi cùng lúc kéo phiên đã lưu về chờ xác nhận       | Medium   | Rủi ro có sẵn; 4.11 không làm nó rộng hơn. Ghi trong `design.md` Error Handling          |
| Bước chặn kê đơn từ chối "dùng thuốc trừ sâu Regent năm lít" | Medium   | Chặn thừa vẫn an toàn; nới bước chặn cần quyết định riêng. R7-01 đếm số câu bị chặn nhầm |

## Nguyên nhân chính

Bản spec đầu ghi sai so với script đo: script thử nhãn lựa chọn trước và có mẹo riêng để đọc ngày, còn spec ghi thứ tự ngược lại và không nhắc mẹo. Phép đo 2 đo đúng thiết kế đã sửa.

## Kiểm tra cuối

- `node /home/minhlh-hapo/code/.claude/scripts/validate-spec-output.cjs specs/ai-draft-replies`: PASS
- Mọi tiêu chí trong `requirements.md` có ít nhất một task phủ.
