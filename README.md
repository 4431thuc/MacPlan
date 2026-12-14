# MacPlan

Web vẽ thép bê tông cốt thép kiểu Allplan (Vite + TypeScript + three.js). Giai đoạn 1: khung app, file, sheet, view 2D/3D, vẽ line, xuất PDF và danh sách thép.

- Quyết định thiết kế: [SPEC.md](SPEC.md) · Nhật ký thay đổi: [history-log.md](history-log.md) · Bàn giao: [HANDOFF.md](HANDOFF.md)

## Chạy

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # ra thư mục dist/
```

Trình duyệt desktop Chrome/Edge để mở/lưu thư mục dự án trực tiếp. Firefox, Safari và điện thoại dùng file `.macplan.json` (File › Open file / Download).

## Dự án mẫu

`public/sample-project/` là một thư mục dự án thật (`project.json`, `sheets/`, `notes/`, `export/`). Có thể chép ra máy rồi mở bằng File › Open.

## Deploy lên web (GitHub Pages)

1. Merge nhánh làm việc vào `main`.
2. Trên GitHub: Settings › Pages › Build and deployment › Source = **GitHub Actions** (làm một lần).
3. Mỗi lần push vào `main`, workflow `.github/workflows/deploy.yml` tự build và đăng. Địa chỉ: `https://<tên-user>.github.io/<tên-repo>/`.

## Phím tắt mặc định

Ctrl+S lưu · Ctrl+Z/Y undo/redo · V chọn · L line · P polyline · R rectangle · C circle · A arc · S section · M move · K copy · Q rotate · T trim · X extend · O offset · Ctrl+A chọn hết · F8 ortho · F10 góc snap · F3 snap · F7 lưới · Z zoom extents · Alt+1/Alt+2 một/hai cửa sổ · Esc huỷ · Del xoá · Ctrl+P xuất PDF. Đổi trong File › Shortcuts.
