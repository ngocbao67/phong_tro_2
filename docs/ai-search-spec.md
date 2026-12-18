# Đặc tả tìm kiếm và tư vấn AI

## Mục tiêu

Hoàn thiện sáu phần đã được thống nhất trong plan. Hai giao diện AI Search và chat nổi dùng chung logic hội thoại. Dữ liệu phòng, chi phí và điều kiện lọc là căn cứ cho kết quả và lời tư vấn.

## 1. Tiêu chí và nhận diện ý định

- Giá có cận dưới, cận trên và toán tử nghiêm ngặt. Giữ tương thích các cờ giá trong session cũ. Câu bổ sung giữ tiêu chí trước đó. Câu thay đổi giá cập nhật toán tử tương ứng.
- Tiện nghi bắt buộc, tiện nghi loại trừ và tiện nghi ưu tiên được lưu riêng. “Không cần wifi” bỏ yêu cầu wifi. “Không có wifi” yêu cầu loại trừ wifi. “Ưu tiên wifi” chỉ ảnh hưởng xếp hạng.
- Hỗ trợ bỏ từng tiêu chí và bắt đầu tìm kiếm mới. Thao tác bỏ chip gửi lệnh có cấu trúc, đồng thời giữ các bộ lọc khác.
- Phân biệt m² với mét, hỗ trợ số thập phân, tên trường và bệnh viện. “Rẻ hơn” luôn hạ trần theo các phòng đang được tham chiếu, giữ ngữ cảnh khu vực.
- Yêu cầu tìm phòng đi kèm lời chào vẫn thực hiện tìm kiếm. Chỉ đường có ưu tiên trước số thứ tự phòng. Nơi xuất phát ngoài tỉnh không làm từ chối yêu cầu tìm tại Thái Nguyên.
- Thiếu địa điểm cho bán kính hoặc tiêu chí mâu thuẫn phải hỏi làm rõ. Ngân sách theo ngày cần làm rõ vì dữ liệu hệ thống là giá tháng.

## 2. Tìm phòng và xếp hạng

- Nguồn dữ liệu chỉ gồm tin available tại Thái Nguyên. Áp dụng đầy đủ giá, diện tích, loại phòng, bán kính, sức chứa, giới tính, tiện nghi bắt buộc và loại trừ trước khi xếp hạng.
- Bán kính dùng Haversine đường chim bay. Phòng thiếu GPS không đạt tiêu chí bán kính.
- Điểm phù hợp và lý do chọn dựa trên tiêu chí và dữ liệu. Không suy diễn chất lượng từ giá cao, không tạo đánh giá sao hoặc tiện nghi không được lưu.
- Phòng thay thế đi kèm danh sách tiêu chí chưa đạt và mức chênh. Xếp theo số điều kiện lệch rồi độ lệch giá/khoảng cách. Tối đa ba gợi ý. Tin chưa duyệt và đã thuê không được gợi ý.
- Không có kết quả phải nêu đúng các ràng buộc gây loại phòng. Lỗi database trả lỗi dịch vụ để người dùng thử lại.

## 3. Hội thoại và API

- POST /api/ai/chat nhận message, session_id tùy chọn và clear_filter tùy chọn. Server sinh ID ngẫu nhiên cho session mới. clear_filter chỉ cho phép tên bộ lọc hợp lệ.
- AI Search và chat nổi cùng gọi API chat. POST /api/ai/search vẫn hỗ trợ tìm một lượt cho các caller cũ.
- Reset xóa session phía server, giao diện và tiêu chí. Hai giao diện dùng session riêng, cùng quy tắc xử lý. Chặn thao tác gửi/reset khi request đang chạy.
- Session có chủ sở hữu chỉ được chủ sở hữu truy cập/xóa. Session khách dùng ID ngẫu nhiên như mã truy cập. Xử lý tuần tự request cùng session trong một process, lấy lại ngữ cảnh mới nhất trước khi xử lý.
- Lưu ID phòng tham chiếu, đọc lại dữ liệu hiện tại trước khi tư vấn chi tiết, so sánh hoặc chỉ đường. Tên phòng được nêu rõ có ưu tiên trước phòng đầu danh sách.

## 4. Tư vấn chi phí và thông tin

- Hỏi thêm khu vực/ngân sách khi thiếu. Phân biệt ngân sách tiền thuê, tổng tiền phòng mỗi tháng và tổng tiền mỗi người.
- Ước tính = tiền thuê + kWh × đơn giá điện + số người × giá nước/người + internet + phí dịch vụ. Tái sử dụng công thức và đơn vị trang chi tiết hiện tại. Mặc định 50 kWh/người/tháng khi chưa có số điện. Hiển thị giả định, tổng phòng, mỗi người và tiền cọc ban đầu. Điện, nước thực tế cần xác nhận với chủ nhà.
- Nếu người dùng cung cấp kWh thì dùng số đó cho cả phòng. Chỉ chia cho số người được người dùng cung cấp hoặc một người khi chưa biết.
- Giá thị trường chỉ được mô tả bằng thống kê các tin còn trống trong dữ liệu hiện tại và ghi rõ phạm vi mẫu. Tư vấn thủ tục dùng checklist, điều kiện cọc và hoàn cọc cần xác nhận theo hợp đồng.
- Câu trả lời kết quả, chi phí, chi tiết và chỉ đường được tạo từ dữ liệu đã kiểm tra. LLM dùng cho hiểu yêu cầu chưa rõ và hội thoại thông thường, đầu ra JSON phải được kiểm tra kiểu, mã hợp lệ và phạm vi trước khi áp dụng.

## 5. Giải thích kết quả trên giao diện

- Mỗi phòng AI có lý do chọn, ước tính chi phí khi phù hợp và các tiêu chí bị lệch nếu là phương án thay thế.
- Hiển thị đúng toán tử giá và tổng số phòng, phân biệt tổng kết quả với tối đa mười thẻ đang hiển thị.
- Chọn chip hoặc lời gợi ý không tự thay đổi những điều kiện chưa được yêu cầu.

## 6. Thời gian xử lý và fallback

- Mỗi lượt xử lý có deadline tổng cấu hình bằng AI_REQUEST_TIMEOUT_MS, mặc định 15 giây. Các lần trích xuất và tạo phản hồi dùng chung ngân sách thời gian.
- Tối đa hai model/lượt gọi. Dừng khi lỗi quyền truy cập hoặc hết hạn, hủy HTTP request thực tế khi timeout. Ưu tiên model đã cấu hình, cache danh sách model theo provider endpoint.
- Có fallback tiếng Việt sử dụng cùng dữ liệu. Không log khóa API hoặc nguyên văn phản hồi lỗi từ nhà cung cấp.
- Giới hạn tin nhắn 2.000 ký tự, kiểm tra body và session ID trước khi xử lý.

## Nghiệm thu

1. Chạy parser giá hiện có và regression cho lời chào kèm tìm kiếm, nơi xuất phát, chỉ đường, phủ định tiện nghi, mét vuông, bỏ tiêu chí và giữ toán tử giá.
2. Kiểm tra bộ lọc bằng dữ liệu cố định, gồm available/pending/rented, GPS thiếu, giá biên, diện tích, tiện nghi, sức chứa và tổng chi phí.
3. Kiểm tra API với database tạm qua luồng tìm phòng → thêm điều hòa → bỏ wifi → rẻ hơn → xem/chỉ đường phòng thứ hai, reset và truy cập sai chủ sở hữu.
4. Mock provider để kiểm tra JSON sai, timeout, giới hạn model và fallback. Không cần khóa dịch vụ thật.
5. TypeScript và build frontend phải chạy thành công. Kiểm tra giao diện AI Search/chat ở trạng thái có kết quả, không có kết quả và bỏ chip.

## Bổ sung P0 cho chat nổi

- “Tài chính 1tr”, “ngân sách 1 triệu” và “mình chỉ có 1 củ” đặt trần tiền thuê 1.000.000 đ/tháng, chưa gồm điện nước. “Dưới” loại giá bằng trần. Khi khách nói rõ tổng chi phí hoặc chi phí mỗi người, dùng ngân sách tương ứng. Giữ các bộ lọc khác khi đổi giá.
- Sau khi lọc, hỏi một câu về thông tin còn thiếu. Nếu chưa có khu vực, hỏi nơi muốn ở gần. Khi đã có khu vực và ngân sách, có thể hỏi số người ở để ước tính điện nước. Hiển thị phương án chưa đáp ứng đủ điều kiện ở nhóm riêng.
- Nút địa điểm hiển thị tên dễ đọc, còn giá trị gửi đi dùng mã điểm mốc như “Gần BVA_TN”. Gõ tên hoặc dùng nút phải chọn cùng địa điểm. Khi khách chỉ nói “gần bệnh viện”, hỏi rõ và gợi ý các bệnh viện trong dữ liệu.
- Sau danh sách phòng, “wifi” hoặc “wifi và điều hòa” bổ sung tiện nghi bắt buộc. Khi đã chọn hoặc đang xem một phòng, trả lời dựa trên tin đó. Những câu ngắn như “tiền nước”, “tiền cọc” và “tổng chi phí” giữ nguyên bộ lọc.
- Session lưu câu hỏi đang chờ về số người, khu vực, ngân sách, chu kỳ thuê, phòng cần hỏi hoặc ý định lọc/hỏi. Câu trả lời ngắn được hiểu theo câu hỏi trước. Người dùng có thể bỏ qua hoặc bắt đầu tìm mới.
- Ngân sách được giữ khi làm rõ ngày/tháng. “2”, “hai người” trả lời câu hỏi số người. Tham chiếu rõ như “phòng thứ hai” được ưu tiên khi người dùng chuyển sang hỏi phòng.
- Hỏi “Còn điều hòa?”, “Giá điện bao nhiêu?” sau khi chọn phòng trả lời dữ liệu phòng và giữ tiêu chí tìm kiếm. Yêu cầu “tìm phòng khác”, “thêm”, “bỏ”, “lọc” cập nhật bộ lọc. Câu hỏi tiện nghi chưa rõ đối tượng được hỏi lại trước khi xử lý.
- Chat nổi gửi mã phòng từ trang chi tiết hiện tại. Backend đọc lại và xác minh tin còn công khai. Tên phòng và số thứ tự được nêu rõ có ưu tiên. Tham chiếu “phòng này” dùng phòng trên trang, các câu tiếp nối dùng phòng đang trao đổi. Tin đã ẩn yêu cầu chọn lại phòng.
- Nếu nhiều tin cùng tên, chat đưa danh sách để chọn số thứ tự. Chọn phòng sau câu hỏi làm rõ tiếp tục trả lời nội dung câu hỏi gốc.

## Bổ sung P1 cho chat nổi

- Câu hỏi điện, nước, internet, cọc, sức chứa, diện tích, vị trí và tiện nghi được trả lời theo đúng trường dữ liệu được hỏi. Câu hỏi nhiều nội dung trả đủ từng nội dung. Phân biệt phí internet và việc tin có ghi nhận wifi. Điều kiện hoàn cọc, an ninh và các thông tin chưa xác minh được ghi rõ cần xác nhận.
- Tính tổng chi phí dùng số người và kWh trong câu hỏi hoặc tiêu chí hiện tại, ghi rõ giả định. Hỏi thông tin một phòng giữ nguyên tiêu chí tìm kiếm.
- API chat trả `actions` gồm nhãn và hành động có cấu trúc. Hành động chọn phòng, hỏi thuộc tính và so sánh dùng mã phòng ổn định. Backend kiểm tra payload, quyền phiên và trạng thái công khai mỗi lần thực hiện. Câu trả lời cho câu hỏi chờ đã đổi loại trả HTTP 409 và giữ nguyên hội thoại.
- Nút gợi ý được sinh theo câu hỏi đang chờ, phòng đang trao đổi, dữ liệu kết quả và tiêu chí hiện tại. Chỉ gợi ý so sánh khi đủ hai phòng. Gợi ý lọc thêm tiện nghi hoặc bỏ bộ lọc giữ những điều kiện còn lại. Frontend hiển thị gợi ý do backend cung cấp và khóa nút khi đang gửi.
- So sánh hai phòng hiển thị bảng giá thuê, tổng chi phí, chi phí mỗi người, diện tích, khoảng cách đường chim bay, tiện nghi ghi nhận, sức chứa và cọc. Nêu khác biệt từ dữ liệu và điều kiện chưa đạt.
- Bảng có thể cuộn ngang bằng chuột, cảm ứng hoặc bàn phím trong khung chat, giữ đủ rộng để đọc trên mobile.
- Nếu chưa rõ ưu tiên, hỏi tổng chi phí, diện tích, khoảng cách, tiện nghi hay tiền cọc. Câu trả lời tiếp nối dùng lại đúng hai mã phòng đã chọn. Số thứ tự sau khi so sánh theo thứ tự hai cột trong bảng. Thiếu điểm mốc hỏi thêm địa điểm. Thiếu GPS hoặc hai phòng bằng nhau không tạo kết luận hơn kém. Phòng được gợi ý chọn phải đáp ứng các điều kiện bắt buộc hiện tại.
- Các trường mới được lưu trong JSON ngữ cảnh hiện có, phiên cũ tiếp tục hoạt động. Endpoint tìm một lượt và các caller chat gửi văn bản vẫn dùng được.

## Bổ sung P2 cho chat nổi

### Khôi phục và tách tài khoản

- Trong mỗi tab, lưu mã phiên, bản nháp và một lượt chưa được xác nhận bằng `sessionStorage`, với khóa riêng cho khách hoặc ID tài khoản. Lịch sử đầy đủ nằm ở SQLite. Reload cùng tab khôi phục hội thoại; đóng tab kết thúc việc lưu mã phiên phía trình duyệt.
- `GET /api/ai/chat/:session_id` trả tin nhắn theo thứ tự, tiêu chí, thẻ phòng, phương án thay thế và hành động. Không chạy lại tìm kiếm hoặc gọi model khi khôi phục. Câu trả lời đã lưu giữ nguyên nội dung; thẻ và hành động tới tin đã ẩn/đã thuê được loại bỏ.
- Đăng nhập/đăng xuất thay mới widget theo danh tính, hủy request và nhận diện giọng nói của phiên trước. Lịch sử của tài khoản không xuất hiện trong widget của khách hay tài khoản khác. Backend kiểm tra chủ sở hữu khi đọc, gửi, gửi lại và xóa.
- Phiên hết hạn trả 404: bỏ mã phiên cũ nếu không còn tin chờ. Lỗi quyền 401/403 xóa dữ liệu liên kết cục bộ. Lỗi mạng/dịch vụ cho phép “Tải lại hội thoại” và chặn gửi tiếp cho đến khi tải được.

### Tin lỗi và chống trùng

- Mỗi lượt có UUID `client_request_id`, mã phiên UUID được tạo và lưu trước lần gửi đầu tiên. Tin chưa được xác nhận giữ nguyên nội dung, hành động và mã phòng tại thời điểm gửi. Reload không tự gửi lại tin.
- Nút “Gửi lại” dùng chính mã lượt và payload ban đầu. Chỉ hoàn tất một lượt tại một thời điểm; phải xử lý tin chờ hoặc làm mới hội thoại trước khi gửi lượt tiếp theo, để giữ đúng ngữ cảnh.
- Máy chủ lưu fingerprint, câu trả lời và ID hai tin nhắn vào `chat_requests`, trong cùng transaction với ngữ cảnh và lịch sử. Retry cùng payload trả lại kết quả đã lưu (`replayed: true`), không gọi AI hoặc cập nhật ngữ cảnh thêm. Cùng mã nhưng payload khác trả 409. Quyền phiên được kiểm tra trước khi trả cache.
- Mất mạng, 408, 429 và 5xx cho phép gửi lại. Lỗi dữ liệu/quyền/hành động không còn phù hợp được hiển thị để làm mới hội thoại. Khi khôi phục, đối chiếu mã lượt trong lịch sử để loại tin chờ đã hoàn tất và tránh hai bong bóng trùng nhau.
- Reset chỉ xóa dữ liệu cục bộ sau khi server xóa thành công; xóa session đồng thời xóa cache chống trùng.

### Chuyển sang danh sách phòng

- “Xem danh sách” gửi toàn bộ `StructuredQuery` qua `ai_query` cùng các tham số thông thường để điền sẵn bộ lọc. Giữ cận giá nghiêm ngặt, diện tích tối đa, sức chứa, giới tính, tiện ích bắt buộc/loại trừ/ưu tiên, ngân sách tổng hoặc mỗi người và mức điện tiêu thụ.
- `GET /api/rooms` kiểm tra `ai_query` và dùng chung bộ đánh giá tiêu chí của AI. Chỉ trả tin available tại Thái Nguyên. Dữ liệu sai, tiêu chí cần làm rõ hoặc kỳ thuê theo ngày trả lỗi rõ ràng, không tự mở rộng kết quả.
- Các tiêu chí bổ sung hiển thị trong phần có thể mở rộng. Đổi cách xem, sắp xếp hoặc chuyển trang giữ tiêu chí. Người dùng sửa cận giá thì dùng cận bao gồm mới; các điều kiện còn lại được giữ. “Đặt lại” bỏ toàn bộ tiêu chí AI.
- Điều hướng từ chat khi đang ở trang danh sách cập nhật cả URL và các trường lọc. Bán kính 0 biểu thị không giới hạn, không vẽ vòng bán kính 0 km.

### Nghiệm thu P2

- Regression API: khôi phục metadata; retry đồng thời và mất phản hồi đầu tiên; retry câu trả lời cho câu hỏi chờ; quyền tài khoản; rollback khi ghi cache thất bại; reset xóa cache; lọc tin đã ẩn; URL giữ tiêu chí và toán tử giá; khoảng cách có/không giới hạn.
- Trình duyệt: reload giữ lịch sử và bản nháp; không tự gửi; tin lỗi tồn tại sau reload; gửi lại phản hồi bị mất không tạo trùng; khôi phục lỗi có nút tải lại; tách khách/tài khoản; kiểm tra giao diện mobile.

## Chạy kiểm tra

```sh
npm install --include=dev
npm run lint
npm run test:ai
npm run build
```

`test:ai` chạy regression, parser giá, bộ lọc giá, bán kính và hội thoại đa lượt trong database tạm. Các bài kiểm tra provider dùng HTTP mock. Database và khóa dịch vụ đang cấu hình cho ứng dụng được giữ riêng trong các process kiểm thử.

Kiểm tra trình duyệt bằng bản build với `SERVE_DIST=true`. Đã xác nhận tìm kiếm nhiều lượt, bỏ chip vẫn giữ trường/ngân sách, phương án thay thế có tiêu chí chưa đạt, reset ở cả hai giao diện, chat nổi và viewport mobile 390px. Xác minh API nhà cung cấp thực tế cần môi trường có khóa dịch vụ và model hợp lệ.

## Sửa phân luồng hỏi đáp và tìm kiếm

- Câu chưa xác định được ý định mặc định là hội thoại, không tự tìm toàn bộ phòng. Chỉ lệnh tìm/lọc, tiêu chí cụ thể hoặc câu trả lời cho bước làm rõ mới tiếp tục tìm kiếm.
- Câu hỏi kiến thức, giải thích chức năng, thủ tục, tư vấn chi phí và khu vực trả lời nội dung được hỏi, không gửi kèm danh sách phòng. Thống kê giá chỉ dùng dữ liệu hiện có và nêu phạm vi mẫu.
- Hỏi đáp giữ tiêu chí và danh sách tham chiếu trước đó. Câu hỏi ngoài chủ đề không tự trả lời bước chọn phòng hoặc chọn điểm mốc đang chờ.
- Hỏi thông tin phòng cụ thể, so sánh và tìm kiếm chủ động tiếp tục dùng luồng hiện có.

## Chạy backend khi phát triển

- `npm run dev` dùng `tsx watch server.ts` để tự nạp thay đổi backend/shared. Vite cập nhật frontend; việc cập nhật frontend không thay thế bước nạp lại API ở process server cũ.
- Client tải lịch sử kiểm tra Content-Type, JSON và cấu trúc phản hồi. Backend cũ trả trang HTML sẽ được báo là phản hồi API không hợp lệ, không bị hiểu thành hội thoại rỗng. Lỗi khôi phục không xóa bản nháp, mã phiên hoặc tin chờ.

## Phạm vi hỏi đáp của bot

- Trước khi xử lý ngữ cảnh hoặc gọi model, phân loại lượt thành hỗ trợ thuê trọ, xã giao, ngoài lĩnh vực hoặc chưa rõ. Phạm vi gồm tìm/so sánh phòng trọ tại Thái Nguyên, dữ liệu phòng, chi phí, tiện nghi và thủ tục thuê trọ.
- Câu ngoài lĩnh vực (thời tiết, thể thao, đầu tư, lập trình, bài tập, du lịch...) nhận lời giải thích ngắn và gợi ý quay về tìm phòng, chi phí hoặc thủ tục. Không gọi model, không tìm phòng, không cập nhật tiêu chí, phòng đang chọn hoặc câu hỏi chờ.
- Xã giao được đáp ngắn gọn. Câu chưa rõ được hỏi lại trong phạm vi hỗ trợ, không suy đoán thành tìm phòng. Câu trả lời ngắn cho bước làm rõ vẫn được xử lý như trước.
- Các gợi ý quay về hỗ trợ là thao tác do người dùng bấm; không tự chạy tìm kiếm. Khôi phục lịch sử giữ đúng gợi ý này. Prompt của model cho câu hỏi thuê trọ cũng giới hạn cùng phạm vi.

## Hoàn thiện trải nghiệm tư vấn và streaming

- Handler chỉ đường và chi tiết phòng đã có: ưu tiên mã phòng được chọn, tên hoặc số thứ tự; kiểm tra lại trạng thái công khai và GPS trước khi trả liên kết Maps. Thiếu GPS thông báo rõ. Chi tiết và ảnh dùng dữ liệu tin đã kiểm tra.
- Lời chào và lời xác nhận reset được rút ngắn, bỏ emoji cố định. Với tìm kiếm có kết quả, đoạn trả lời chỉ tóm tắt số phòng và thông tin chi phí khi cần; thẻ phòng giữ các chi tiết và lý do phù hợp.
- Các câu tư vấn thủ tục, khu vực, tổng quan chi phí và kiến thức thuê trọ dùng model đang cấu hình để diễn đạt tự nhiên, tối đa ba câu/100 từ. Fallback ngắn, không emoji cố định. Câu trả lời về thuộc tính phòng, số tiền, thống kê và so sánh vẫn được tạo trực tiếp từ dữ liệu. Câu ngoài phạm vi không gọi model.
- Với kết quả tìm kiếm đủ ngữ cảnh, model chọn/sắp xếp 3–4 ID từ tập hành động hợp lệ do backend sinh. Không cho model tự tạo mã phòng, payload hoặc nhãn có ý nghĩa khác với hành động. JSON sai, ID lạ, trùng lặp hoặc hết thời gian dùng lại chips theo ngữ cảnh. Khôi phục hội thoại giữ thứ tự còn hợp lệ.
- Memory gồm tám tin gần nhất và bản tóm tắt có cấu trúc: tiêu chí hiện tại, phòng đang chọn, câu hỏi chờ, cặp so sánh, mã phòng tham chiếu và tối đa sáu yêu cầu thuê trọ cũ (180 ký tự/yêu cầu). Không tái sử dụng phát biểu cũ của bot thành dữ kiện đã xác minh. System prompt đánh dấu memory là dữ liệu; trạng thái hiện tại có ưu tiên hơn yêu cầu cũ.
- `POST /api/ai/chat` tiếp tục hỗ trợ JSON. Client chat nổi gửi `Accept: text/event-stream` để nhận SSE: `start`, `delta`, `reset`, `complete`, `error`. Nội dung do model tạo truyền theo chunk thực của provider. Nội dung có sẵn từ dữ liệu được gửi nguyên khối, không giả lập gõ từng ký tự.
- Chỉ sự kiện `complete` xác nhận lượt đã được lưu atomically. `reset` bỏ phần model đang trả lời dở để thay bằng fallback. Mất kết nối hoặc thiếu `complete` giữ tin chờ để gửi lại với cùng mã lượt; cache dùng chung cho JSON/SSE. Lỗi quyền và payload được trả bằng HTTP trước khi bắt đầu stream.
- Frontend có bong bóng trả lời dần, con trỏ và trạng thái chờ. Khi lỗi, bỏ nội dung dở và giữ nút Gửi lại. Reload đọc lịch sử máy chủ, không tự gửi lại. Không lưu thêm bản sao toàn bộ lịch sử ở trình duyệt.
- Kiểm thử gồm byte UTF-8 bị chia nhỏ, reset/truncated stream, provider mock trả chunk thực, timeout/fallback, memory, chips không hợp lệ, quyền phiên và retry giữa hai kiểu transport. Kiểm thử provider thật cần khóa và model hợp lệ trong môi trường triển khai.
