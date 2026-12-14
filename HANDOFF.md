# MacPlan — Ghi chú bàn giao phiên (14.12.2026)

Dùng để mở phiên mới (ví dụ trên điện thoại) và làm tiếp. Chi tiết quyết định nằm ở [SPEC.md](SPEC.md).

## Yêu cầu gốc của người dùng
Web vẽ thép giống Allplan, nền three.js. Lưu dữ liệu dạng html, md, json. Cấu trúc mở/xem/sửa file giống sheet số trong Allplan; link xám = xem, vàng = sửa, đỏ = tạo và sửa. Có trang layout riêng như Allplan. Đích cuối: xuất bản vẽ thép PDF, IFC, DWG, abs thép, báo cáo thép (PDF, XLS), báo cáo model/block/object.

## Đã làm
- Hỏi trắc nghiệm 6 đợt, chốt toàn bộ quyết định (xem SPEC.md mục 1, 8, 8b).
- Giai đoạn 1 đã code xong (V0.1.0, xem SPEC 8e và README.md). `npm run dev` để chạy, `npm run build` để build.

## Tóm tắt quyết định
- Vite + TypeScript + three.js; File System Access API (Chrome/Edge).
- JSON = dữ liệu gốc, MD = ghi chú/báo cáo, HTML = bản xem tĩnh.
- Eurocode/DIN, B500B, Ø 6-8-10-12-14-16-20-25-28-32-40. UI tiếng Anh, mm/cm/m, góc 0–360°.
- Sheet: cây nhiều tầng, sheet có ID + tên; xám/vàng/đỏ, nhiều xám + nhiều vàng, chỉ 1 đỏ. File sheet đặt theo ID nội bộ.
- Thư mục dự án: `project.json` + `sheets/` + `notes/` + `export/`.
- Thép tham chiếu host qua `hostId` (host được ở sheet khác); cover theo nhóm thép; mác bê tông là attribute.
- Undo/redo theo sheet đỏ; autosave IndexedDB; ghi file khi Save.
- Snap đủ loại + dynamic input + ortho/polar; view chia 2–4 cửa sổ Plan/Section/3D.
- Xuất: MVP PDF vector; sau đó báo cáo PDF/XLSX/CSV, IFC4 (chừa import), DXF trước DWG sau; abs thép chừa chỗ, chờ repo abs viewer của người dùng.

## Lộ trình
1. Khung app + file + sheet ✅ (V0.1.0)
2. Cấu kiện 3D ← **giai đoạn tiếp theo** → 3. Đặt thép → 4. Layout + PDF → 5. Abs/Excel/báo cáo → 6. IFC/DXF

## Việc đang dở
- Code nằm ở nhánh `claude/clever-hypatia-vj13j2`, chưa merge vào `main`. Để deploy: merge vào `main`, bật Settings › Pages › Source = GitHub Actions.
- Đã chốt (SPEC 8c): ID sheet M001/L001, ribbon đủ khung tab, phím tắt mặc định + trang Settings đổi phím. Đợt 8 (SPEC 8d): status bar, tỉ lệ annotation, góc snap. **Không còn câu hỏi mở: sẵn sàng code giai đoạn 1.**

## Bước tiếp theo
Đợt 12 đã code (V0.4.0): sửa panel, công cụ 2D, section box trong Plan, PDF có dim/khổ giấy. Tiếp theo: người dùng thử bản deploy rồi tinh chỉnh; sau đó giai đoạn 2 (cấu kiện 3D từ plan/section), layout viewport tham chiếu section + tỉ lệ riêng (giai đoạn 4), abs/list thép chi tiết (gần cuối).

## Quy tắc người dùng
Trao đổi bằng tiếng Việt; ghi mọi thay đổi vào `history-log.md` (có mã semver); dùng skill `ponytail` mức `full`.
