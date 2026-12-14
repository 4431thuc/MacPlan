## 14.12.2026 - V1.0.0
- Thêm SPEC.md: tổng hợp quyết định ban đầu (stack, sheet xám/vàng/đỏ, cấu kiện, thép, layout, xuất, lộ trình).
- Bổ sung vào SPEC.md các quyết định chi tiết: schema sheet, undo/autosave, snap, thép chuẩn, cover theo nhóm thép, view, section.
- Thêm mục 8b SPEC.md: chi tiết giai đoạn 1 (thư mục dự án, cây sheet, panel, vùng vẽ).
- Thêm HANDOFF.md: tóm tắt trao đổi để mở phiên khác làm tiếp.

## 14.12.2026 - V1.1.0
- Chốt 3 mục còn mở của giai đoạn 1 (SPEC.md mục 8c): ID sheet = số + tiền tố loại (M001/L001), ribbon dựng đủ khung tab (nút chưa làm bị mờ), phím tắt mặc định kiểu CAD + trang Settings để đổi phím.
- HANDOFF.md: cập nhật việc đang dở, đánh dấu sẵn sàng code giai đoạn 1.

## 14.12.2026 - V1.2.0
- Thêm SPEC.md mục 8d: status bar mỗi cửa sổ view, tỉ lệ view 2D là tỉ lệ annotation (không phải zoom), góc snap chọn trước cho con trỏ khi vẽ/move.

## 14.12.2026 - V1.3.0 (app V0.1.0)
- Code giai đoạn 1: Vite + TypeScript + three.js. Ribbon đủ tab, cây sheet (xám/vàng/đỏ/off, kéo thả, đổi tên, khóa, ẩn, lọc), 4 cửa sổ Plan/Section A/Section B/3D chia được, status bar, tỉ lệ annotation, góc snap, ortho, dynamic input (Length, Tab, Angle), vẽ Line, undo/redo theo sheet đỏ, autosave IndexedDB, mở/lưu thư mục hoặc file bundle.
- Dự án mẫu (`public/sample-project`): 4 sheet model/thép + 1 layout, notes, export.
- Xuất PDF vector (A3) và danh sách thép (dialog + CSV). Trang Settings đổi phím tắt.
- Giao diện điện thoại (viewer) và workflow deploy GitHub Pages khi push vào `main`.
- Thêm README.md và SPEC mục 8e.

## 14.12.2026 - V1.4.0 (app V0.2.0)
- Popup chọn dự án khi mở trang (tiếp tục phiên, mẫu, mở thư mục/file, tạo trống); tách bundle, tải three.js và jsPDF muộn.
- Panel trái/phải thu gọn được; cây sheet có mã trước tên và 3 ô màu nhanh (bấm lại để Off).
- Làm lại style (icon SVG, bo góc, màu), thêm hiệu ứng hover cho giao diện, view 2D/3D (tô sáng + tooltip), bấm chọn đối tượng trong 3D.
- SPEC mục 8f.

## 14.12.2026 - V1.5.0 (app V0.3.0)
- Dự án mẫu tổ chức lại thành 4 thư mục chính: General, Model, Rebar, Import (SPEC 8g). Tách model theo cấu kiện (M004–M006), thép theo cấu kiện (M007–M009), thêm detail, legend, axis 3D, title block, mẫu DXF.
- Cây sheet: 3 ô màu đổi thứ tự xám · vàng · đỏ, ô xám sáng hơn. Dự án trống để cây rỗng, sheet/thư mục thêm được ở gốc.

## 14.12.2026 - V1.6.0
- Chốt đợt hỏi 12 (SPEC 8h): sửa thuộc tính trong panel, đủ 4 nhóm công cụ 2D, PDF thêm dim/nhãn thép/khổ giấy/hướng, abs để cuối, và thiết kế section box thay Section A/B cố định (hộp 3D + hướng nhìn, thể hiện trong plan, hatch + nét cắt/thấy/khuất, layout tham chiếu section + tỉ lệ riêng).

