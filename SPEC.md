# MacPlan — SPEC (bản nháp 1)

Web vẽ thép bê tông cốt thép theo kiểu Allplan. Cập nhật: 14.12.2026.

## 1. Quyết định đã chốt

| Mục | Quyết định |
|---|---|
| Stack | Vite + TypeScript + three.js |
| File | File System Access API (Chrome/Edge), fallback import/export |
| Dữ liệu | `.json` = gốc, `.md` = ghi chú/báo cáo, `.html` = bản xem tĩnh |
| Tiêu chuẩn | Eurocode / DIN (B500, DIN 1045, hình uốn BS8666/DIN) |
| UI | Tiếng Anh (MVP), ribbon trên, cây sheet bên trái, thuộc tính bên phải; chuỗi tách ra file ngôn ngữ |
| Đơn vị | mm, cm, m; góc 0–360° |
| Nhập hình học | View 2D plan + section, đặt thép trong mặt cắt, 3D hiển thị song song |
| MVP | Model 3D bê tông + đặt thép + layout + PDF vector |

## 2. Cấu trúc sheet (building structure)

- Cây nhiều cấp: Project > Building > Storey > Sheet (số).
- Mỗi sheet = 1 file JSON. Trạng thái:
  - **Xám** = chỉ xem (hiển thị, không sửa)
  - **Vàng** = sửa (edit)
  - **Đỏ** = tạo + sửa (active)
- Quy tắc: nhiều xám, nhiều vàng, **chỉ 1 đỏ**.
- Layout là loại sheet riêng (trang in), không nằm trong cây model.

## 3. Cấu kiện bê tông

Dầm, cột (nhiều tiết diện), sàn/bản (có độ dốc), móng, tường (thường, tam giác, hình thang), cầu thang (treppen), ramp dốc, ramp xoắn, cầu thang xoắn, cọc có thép xoắn.

## 4. Đặt thép

Thanh đơn lẻ (polyline), thanh cong theo bán kính, thanh spline, thép xoắn, nhóm theo khoảng cách, nhóm biến thiên, đai (dầm/cột, có bước), lưới thép (mesh), các loại đầu liên kết, sản phẩm liên kết thép (khai báo nhà sản xuất, loại, kiểu liên kết, hình dạng).

## 5. Layout (bản vẽ in)

Khổ A0–A4, khung tên, nhiều viewport (plan/section/3D), tỉ lệ. Thư viện template: để sau.

## 6. Xuất

| Giai đoạn | Định dạng |
|---|---|
| MVP | PDF vector (jsPDF/pdf-lib, dựng từ hình học 2D) |
| Sau | Báo cáo model/block/object: PDF, XLSX, CSV |
| Sau | IFC4 (IfcReinforcingBar/Mesh + cấu kiện, web-ifc), **chừa chỗ cho import IFC** |
| Sau | DXF trước, DWG sau (cần converter ngoài) |
| Sau | Abs thép (bảng kê: hình uốn, chiều dài, mác, pos, khối lượng) dựa trên toàn bộ thép của các sheet vàng + đỏ đang link. **Chỉ chừa chỗ**; làm sau khi tham khảo repo abs viewer của người dùng |

## 7. Lộ trình

1. Khung app + file + sheet (cây, 3 trạng thái, mở/lưu JSON)
2. Cấu kiện 3D
3. Đặt thép
4. Layout + PDF
5. Abs / Excel / báo cáo
6. IFC / DXF (+ import IFC)

## 8. Quyết định chi tiết (đợt 2)

- **Schema sheet JSON**: danh sách object (cấu kiện, thép, 2D) có `id` duy nhất; thép tham chiếu host qua `hostId`, host được phép ở sheet khác (thấy khi sheet host được link).
- **Undo/redo**: theo sheet đỏ. Autosave vào IndexedDB, ghi file khi bấm Save.
- **Snap**: điểm cuối, trung điểm, giao điểm, lưới; nhập số bằng bàn phím (dynamic input); ortho/polar; snap lên mặt/cạnh cấu kiện 3D (làm sau).
- **Thép**: B500B, Ø 6-8-10-12-14-16-20-25-28-32-40, bảng cấu hình sửa được trong project.
- **Cover**: theo **từng nhóm thép**, người dùng chỉnh được; không ràng buộc với host. Mác bê tông, cấp phơi nhiễm chỉ là **attribute** của cấu kiện, không ảnh hưởng thép.
- **View**: chia 2–4 cửa sổ (Plan, Section, 3D), kéo đổi kích thước; section định nghĩa bằng mặt phẳng cắt vẽ trên plan.
- **Section trong layout**: tính lại 2D từ model 3D (cắt hình học), nét thấy/khuất, hatch bê tông, liên kết với model.

## 8b. Chi tiết giai đoạn 1

- **Thư mục dự án**: `project.json` (cây thư mục/sheet) + `sheets/` (mỗi sheet 1 file, đặt tên theo id nội bộ) + `notes/` (.md) + `export/` (.html…).
- **Cây**: như Allplan, nhiều tầng thư mục; mỗi thư mục chứa được cả thư mục con và sheet. Sheet có **ID** (tự cấp, ổn định) và **tên** người dùng sửa được; đổi tên/số không đổi tên file, không hỏng tham chiếu.
- **Panel sheet**: click ô trạng thái mỗi dòng để đổi xám/vàng/đỏ; thêm, đổi tên, xóa, kéo thả đổi nhóm; nhân đôi, ẩn/hiện, khóa; tìm kiếm/lọc theo tên và trạng thái.
- **Vùng vẽ**: Plan/Section/3D chia cửa sổ hoạt động, có lưới, orbit, vẽ line 2D đơn giản để thử luồng sheet (màu theo trạng thái xám/vàng/đỏ, lưu/mở dữ liệu thật).

## 8c. Chốt nốt giai đoạn 1 (đợt 7)

- **ID sheet**: số + tiền tố loại, cấp tự động, không đổi: `M001` (model), `L001` (layout)… Tên file = ID (`sheets/M001.json`). Bộ đếm theo từng tiền tố lưu trong `project.json`.
- **Ribbon**: dựng đủ khung tab File / Model / Reinforcement / Layout / Export. Nút chưa làm hiển thị mờ (disabled), bật dần theo giai đoạn. Giai đoạn 1 chỉ nút File (New/Open/Save), View (chia cửa sổ, lưới, snap), Draw (Line) chạy thật.
- **Phím tắt**: có bộ mặc định kiểu Allplan/CAD (Ctrl+S/Z/Y, L = Line, F8 ortho, F3 snap, Esc huỷ lệnh, Del xoá, chuột giữa pan/orbit). Có trang **Settings > Shortcuts** để đổi phím; ánh xạ lưu riêng (localStorage + xuất/nhập JSON), lệnh tra theo `commandId`, không gắn cứng phím vào code.

## 8d. Status bar, tỉ lệ annotation, góc snap (đợt 8)

- **Status bar** ở đáy mỗi cửa sổ view (Plan/Section/3D), gồm: tọa độ con trỏ X,Y (theo đơn vị đang chọn); góc + khoảng cách từ điểm đầu lệnh tới con trỏ; nút bật/tắt Ortho, Polar, Snap, Grid (F8/F3); tên sheet đỏ + lệnh đang chạy; tỉ lệ annotation hiện hành. Chuỗi tách ra file ngôn ngữ.
- **Tỉ lệ view 2D = tỉ lệ annotation**, KHÔNG phải zoom. Quyết định cỡ chữ, label, kích thước (dim), ký hiệu, độ dày nét của bản vẽ: cỡ trên giấy × tỉ lệ = cỡ trong model (vd text 2.5 mm giấy ở 1:50 = 125 mm model). Zoom chuột chỉ đổi cách nhìn, không đổi tỉ lệ. Chọn từ dropdown 1:1, 1:5, 1:10, 1:20, 1:25, 1:50, 1:100, 1:200, 1:500 hoặc nhập tùy ý. Lưu theo view/sheet trong JSON; layout (giai đoạn 4) dùng lại cùng tỉ lệ cho viewport.
- **Góc snap cho con trỏ**: người dùng chọn trước một góc (0–360°, 0° = +X, ngược chiều kim đồng hồ) trong status bar; khi vẽ hoặc move, con trỏ tự hút và khóa dọc theo tia góc đó từ điểm gốc (kèm thước/đường dẫn hiển thị), để vẽ thẳng đúng hướng. Giai đoạn 1: một góc chọn trước + hướng ngược lại (+180°); dự phòng ô bước tăng (vd 15°) để mở rộng thành polar. Vẫn nhập tay Length/Angle bằng dynamic input (Tab đổi ô, Enter xác nhận) và ghi đè được góc snap. Ortho (F8) = trường hợp riêng với góc 0°/90°.

## 8e. Giai đoạn 1 đã làm (V0.1.0, đợt 9)

- **Web PC là chính**, điện thoại dùng để xem: màn hình ≤ 860 px chuyển sang chế độ viewer (1 cửa sổ + thanh tab Plan/Section A/Section B/3D, cây sheet dạng ngăn kéo, ẩn công cụ vẽ). Vẫn xuất PDF và danh sách thép được trên điện thoại.
- **Dự án mẫu** trong `public/sample-project/`: xem mục 8g (cây 4 thư mục chính).
- **Kỹ thuật**: 3D dùng three.js (Z hướng lên, orbit); Plan/Section vẽ bằng Canvas 2D (nét dày, chữ, dim, hatch sau này, và cùng hình học với PDF). 4 loại view: Plan (XY), Section A (XZ), Section B (YZ), 3D. Section hiện là hình chiếu, chưa phải mặt cắt vẽ trên plan (làm ở giai đoạn 2–3).
- **Thêm so với kế hoạch**: trạng thái "Off" (sheet không hiển thị); khóa sheet chỉ cho xám; bundle 1 file `.macplan.json` để mở/lưu khi trình duyệt không có File System Access API (Firefox, Safari, điện thoại); xuất PDF vector (khổ A3, tỉ lệ = annotation scale, tự tăng tỉ lệ nếu không vừa) và bảng thép CSV/dialog (chỉ tính sheet vàng + đỏ).
- **Chưa làm ở giai đoạn 1**: chọn/sửa thuộc tính trong panel, di chuyển (move), hatch bê tông, dim trong PDF, layout thật, XLSX, IFC, DXF, abs.
- **Deploy**: `.github/workflows/deploy.yml` build Vite và đưa lên GitHub Pages mỗi khi push vào `main`. Vite `base: './'` nên chạy ở mọi đường dẫn.

## 8f. Tinh chỉnh giai đoạn 1 (V0.2.0, đợt 10)

- **Popup chọn dự án luôn hiện khi mở trang**, trang chưa tải gì cho tới khi chọn: Tiếp tục phiên gần nhất (autosave, kèm tên/số sheet/giờ lưu), Dự án mẫu, Mở thư mục (Chrome/Edge), Mở file `.macplan.json`, Tạo dự án trống (tên, đơn vị, tỉ lệ annotation). Mở lại bằng File › Projects (đóng được). Bản tải đầu chỉ ~18 KB; three.js + giao diện (`app`) tải sau khi chọn, jsPDF tải khi xuất PDF.
- **Panel trái/phải thu gọn thành thanh hẹp** (nút ‹ ›, bấm thanh để mở lại), nhớ trạng thái.
- **Cây sheet**: mã sheet đứng trước tên; 3 ô màu đỏ · vàng · xám trước mã. Bấm ô = đặt trạng thái, bấm lại ô đang sáng = Off. Sheet khóa chỉ dùng được ô xám.
- **Style**: nền tối kiểu CAD, icon SVG đồng bộ, bo góc, bóng, hiệu ứng chuyển. **Hover**: nút ribbon, tab, dòng cây, ô màu, thẻ popup; trong view 2D và 3D, đối tượng dưới con trỏ sáng lên kèm tooltip (tên, loại, kích thước/pos, sheet); bấm trong 3D cũng chọn đối tượng (đồng bộ với 2D).
- Còn lại chưa làm: chọn/sửa thuộc tính trong panel, move, mặt cắt thật.

## 8g. Cây thư mục mẫu 4 mục chính (V0.3.0, đợt 11)

- Dự án mẫu không còn thư mục gốc; mức trên cùng là 4 thư mục (chỉ là gợi ý, người dùng sửa/xóa/đổi tên tự do, dự án trống không tự tạo):
  - **General**: Details (M001 mặt cắt dầm 300/500), Title blocks (L001 khung tên A3, L002 layout mẫu), Legends (M002), Axis 3D (M003)
  - **Model**: Building A › Ground Floor (M004 dầm B1, M005 cột C1), Foundation (M006 móng F1), mỗi cấu kiện một sheet
  - **Rebar**: phản chiếu cây Model: M007 thép dầm, M008 thép cột, M009 thép móng (số pos duy nhất toàn dự án)
  - **Import**: M010 mẫu DXF giả lập (đường biên + lưới trục), chờ giai đoạn IFC/DXF
- ID giữ nguyên tiền tố M (sheet model, gồm cả thép/import/general) và L (layout).
- 3 ô màu trong cây sheet đặt theo thứ tự **xám · vàng · đỏ**, ô xám sáng hơn.

## 8h. Chi tiết đợt 12: chọn/sửa, công cụ 2D, PDF, section box (đã code V0.4.0)

**Chọn và sửa thuộc tính**: sửa trực tiếp trong panel phải (tên, kích thước, mác bê tông, Ø, bước/số lượng, cover…), có undo/redo theo sheet đỏ.

**Công cụ 2D cần thêm** (cả bốn nhóm): Move/Copy/Rotate (snap + nhập số); Polyline + Rectangle; Circle + Arc (cần cho thanh cong sau này); Trim/Extend/Offset.

**PDF**: thêm kích thước (dim) và nhãn thép; chọn khổ A0–A4 và hướng giấy. Chưa cần: chọn nhiều view/nhiều trang, ô thông tin khung tên (để sau, kèm layout).

**Abs / danh sách thép chi tiết**: chưa quan tâm, làm ở giai đoạn gần cuối (giữ bảng thép đơn giản hiện tại).

**Section box (thay Section A/B cố định)**, kiểu Allplan:
- Section là một **khối hộp 3D** bao một vùng, có **một hướng nhìn** (một phía). Hộp được đặt lên mặt bằng (hiện đường bao + mũi tên hướng nhìn trên plan, có tên A, B, C…). Hiển thị mọi đối tượng nằm gọn trong hộp theo hướng nhìn đã định.
- Section được **thể hiện chung trong cửa sổ Plan**: kết quả section đặt thành khung view ngay trong không gian 2D của plan (cạnh model, có tiêu đề), thay cho hai cửa sổ Section A/B hiện nay (cửa sổ Plan, 3D còn lại; sẽ bỏ nút Section A/B cố định).
- Nội dung hình section: **phần cắt bê tông có hatch**; **thép phân biệt cắt/thấy** (thanh cắt ngang = vòng đặc đúng Ø, thanh nằm trong mặt cắt = nét dày, thanh phía sau = nét mảnh); có **nét khuất (nét đứt)**.
- Tính lại 2D từ model 3D (cắt hình học hộp bê tông và polyline thép), không lưu hình tĩnh.
- **Layout** cắt ghép nhiều view từ plan: mỗi viewport **tham chiếu mã section** (hoặc plan) kèm **tỉ lệ riêng**; sửa model/thép thì viewport tự cập nhật.
- Lưu section thành đối tượng của sheet (loại `section`: hộp, hướng nhìn, tên) để tham chiếu từ layout.

**Thứ tự đề xuất**: (1) chọn + sửa panel + Move/Copy/Rotate; (2) Polyline/Rectangle/Circle/Arc + Trim/Extend/Offset; (3) section box + view trong plan; (4) PDF dim + khổ giấy + hướng.

**Triển khai V0.4.0 (đợt 12):** undo/redo dùng chung (mỗi bước chụp lại objects của mọi sheet bị đổi, thay cho "theo sheet đỏ"); `SectionObj {p1,p2,side,depth,z0,z1,place}` với khung u (p1→p2), w (hướng nhìn), v = Z; `section.ts` tính phần cắt, cạnh thấy/khuất, thép dot/end/inplane/behind; `draw.ts` dùng chung cho canvas và PDF. Hạn chế: chỉ mặt cắt đứng, Trim/Extend chỉ cho line, đặt thép trong section để sau, hộp bê tông chỉ xoay bội số 90°.

## 9. Còn mở (hỏi khi tới giai đoạn)

Hình học chi tiết từng cấu kiện xoắn/spline, bảng đầu liên kết, hình uốn BS8666/DIN, template khung tên, format abs (chờ repo abs viewer).
