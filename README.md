# Tolo New Year Party 2027 — Web App

Web sự kiện & minigame cho **Tolo New Year Party 2027** (`Vite + React 19 + TypeScript + Tailwind CSS v4 + Convex + Vercel`).

---

## 1. Khởi chạy Local (dành cho dev mới — 5 phút)

### Yêu cầu

- **Node.js 20+** (khuyến nghị Node 22)
- `npm`

### Cài đặt & chạy

```bash
git clone git@github.com:thanhmmo19/tolo-in-borderland.git
cd tolo-in-borderland
npm install
```

Chọn **1 trong 2 cách** chạy local:

- **Cách A — Chạy đầy đủ Frontend + Convex Local DB ngay trên máy (khuyên dùng cho dev mới, không cần tài khoản Convex):**

  ```bash
  # Terminal 1: chạy Convex backend + DB cục bộ (offline được)
  npx convex dev --local

  # Terminal 2: chạy Vite frontend
  npm run dev:frontend
  ```
- **Cách B — Chạy nhanh giao diện bằng chế độ Local Preview (lưu tạm trong `localStorage`, không cần backend):**

  ```bash
  npm run dev:frontend
  ```

Mở trình duyệt:

- Trang chính: `http://localhost:5173/`
- Trang quản trị BTC: `http://localhost:5173/host` _(PIN mặc định môi trường dev: `TOLO52`)_

---

## 2. Lệnh kiểm tra bắt buộc trước khi mở PR

```bash
npm run format      # Tự format code bằng Biome
npm run lint        # Kiểm tra lint (Biome)
npm run typecheck   # Kiểm tra TypeScript (frontend + convex)
npm test            # Chạy unit test (Vitest)
npm run test:e2e    # Chạy E2E test trên trình duyệt thật (Playwright — lần đầu chạy: npx playwright install chromium)
npm run build       # Build production (Vite)
```

GitHub Actions (`.github/workflows/ci.yml`) sẽ tự động chạy lại toàn bộ các bước trên cho mọi Pull Request vào `develop` và `main`.

---

## 3. Quy trình Git & 3 Môi trường

```text
feature/<ten-tinh-nang> ──(PR)──▶ develop ──▶ Staging / Test (Vercel Preview + Convex Staging)
                                     │
                                 (Test OK)
                                     ▼
                                    main   ──▶ Production (Vercel PROD + Convex PROD)
```

- **Tạo nhánh mới:** luôn tách nhánh từ `develop` (`git checkout develop && git pull && git checkout -b feature/<ten>`).
- **Merge PR vào `develop` / `main`:** chủ repo chọn **Squash and merge** trên GitHub để Vercel Hobby tự động deploy.
- **Không push trực tiếp lên `main`**.

---

## 4. Cấu trúc thư mục

```text
├── convex/                  # Backend API & DB schema chạy trên Convex Cloud
│   ├── schema.ts            # Định nghĩa các bảng (players, sessions, scoreLogs, counters)
│   ├── players.ts           # Đăng ký, lấy thẻ cá nhân, đếm số người chơi
│   ├── admin.ts             # API cho trang quản trị /host
│   ├── auth.ts              # Xác thực người chơi (giai đoạn game)
│   └── sheetSync.ts         # Đồng bộ ngầm sang Google Sheet (chỉ trường công khai)
├── shared/                  # Logic & cấu hình dùng chung cho cả Frontend và Convex
│   ├── event.ts             # Ngày giờ sự kiện, thông tin thanh toán
│   ├── registration.ts      # Validation email @evizi.com, sinh mã 5 số
│   ├── cards.ts             # Bộ bài 52 lá & chất bài
│   └── game.ts              # Kiểu dữ liệu & helper cho minigame
├── src/
│   ├── config/              # Nội dung chữ teaser (teaserContent.ts)
│   ├── components/          # UI dùng chung (Button, GlassPanel, DigitalCountdown, AmbientStage...)
│   ├── features/
│   │   ├── slides/          # 4 bước mở màn & đăng ký
│   │   ├── registration/    # Thẻ xác nhận, QR thanh toán, hooks Convex
│   │   └── games/           # (Sắp tới) Mỗi minigame đặt trong 1 thư mục riêng: games/<game-id>/
│   └── pages/               # HomePage, PassPage, HostPage, LoginPage, PlayPage
└── tests/                   # Unit & security tests (Vitest)
```

---

## 5. Quy ước khi nhiều người cùng code

1. **Tách module cho từng minigame:** mỗi game đặt gọn trong `src/features/games/<game-id>/` và `convex/games/<game-id>.ts`, cập nhật điểm qua bảng `scoreLogs` & `players.score` để tránh conflict Git.
2. **Bảo mật & Bí mật chủ đề:**
   - Không commit `.env.local`, `docs/`, `design/` (đã nằm trong `.gitignore`).
   - Không để lộ tên chủ đề chính thức trên giao diện/metadata công khai trước khi BTC công bố.
   - Không trả `secretCode`, `token`, `passwordHash` qua các query công khai hoặc Google Sheet.
