# AGENTS.md — Quy chuẩn phát triển dự án Tolo New Year Party 2027

File này chứa các quy tắc bắt buộc cho **mọi AI coding agent** (Antigravity, Claude Code, Codex, Cursor…) và lập trình viên khi làm việc trên repository này. **Luôn đọc kỹ trước khi sửa hoặc thêm code.**

---

## 1. Tổng quan & Tech Stack

- **Sản phẩm:** Web sự kiện & minigame cho **Tolo New Year Party 2027** (tên gọi giai đoạn teaser: `The 52nd Night`).
- **Frontend:** Vite 8 + React 19 + TypeScript + Tailwind CSS v4 + Motion + React Router.
- **Backend & DB:** Convex (`convex/`).
- **Tooling:** Biome (`format` / `lint`), TypeScript (`tsc -b`), Vitest (`test`).
- **Hosting:** Vercel (`main` → Production `tolo-nyp-2027.vercel.app`, `develop` → Test `tolo-nyp-2027-test.vercel.app`).

---

## 2. Quy tắc BẮT BUỘC (Không được vi phạm)

### Bảo mật chủ đề (Teaser Phase)

- **KHÔNG để lộ tên chủ đề/phim chính thức** ở bất kỳ đâu trên giao diện công khai, `<title>`, meta tags, `og-image`, file lịch `.ics` / Google Calendar, hay URL cho đến khi BTC xác nhận mở khoá.

### Bảo mật dữ liệu & Chống gian lận

- **KHÔNG bao giờ** trả về `secretCode`, `token`, `passwordHash`, `passwordSalt` trong các query công khai (`publicPass`, `count`) hoặc gửi sang Google Sheet (`convex/sheetSync.ts`).
- Mọi endpoint quản trị trong `convex/admin.ts` **bắt buộc** xác thực `HOST_PIN` (`assertHostPin`).
- Mọi dữ liệu người dùng nhập phải được validate & normalize ở **cả frontend lẫn backend** thông qua `shared/registration.ts` (chỉ nhận `@evizi.com`, chặn âm thầm alias `+`, chặn trùng email, sinh `secretCode` 5 chữ số duy nhất).
- Khi xuất CSV hoặc đồng bộ Google Sheet, **bắt buộc** chống formula injection (`=`, `+`, `-`, `@`).

### Vệ sinh Repository

- **KHÔNG bao giờ** commit hoặc push `.env`, `.env.local`, `docs/`, `design/`.
- Không sửa global `~/.gitconfig` của máy dev.

---

## 3. Kiến trúc & Quy ước thư mục

```text
├── shared/                  # Logic & config thuần TypeScript dùng chung Frontend + Convex
│   ├── event.ts             # Ngày giờ sự kiện, thông tin thanh toán QR
│   ├── registration.ts      # Validation, chuẩn hoá email, sinh mã 5 chữ số
│   ├── cards.ts             # Bộ bài 52 lá & chất bài
│   └── game.ts              # Kiểu dữ liệu & helper dùng chung cho minigame
├── convex/                  # Backend API & DB schema chạy trên Convex Cloud
│   ├── schema.ts            # Bảng: players, sessions, scoreLogs, counters
│   ├── players.ts           # Đăng ký, myPass, publicPass, count
│   ├── admin.ts             # API trang quản trị /host
│   ├── auth.ts              # Đăng nhập người chơi (giai đoạn game)
│   ├── sheetSync.ts         # Background action sync sang Google Sheet (chỉ trường public)
│   └── games/               # (Mới) Mỗi minigame đặt 1 file riêng: games/<game-id>.ts
├── src/
│   ├── config/              # Toàn bộ nội dung chữ tiếng Việt tập trung tại teaserContent.ts
│   ├── components/          # UI component tái sử dụng (Button, GlassPanel, DigitalCountdown...)
│   ├── features/
│   │   ├── slides/          # 4 bước mở màn & form ghi danh
│   │   ├── registration/    # EntryPassCard, storage, hooks Convex
│   │   └── games/           # (Mới) Mỗi minigame đặt 1 thư mục riêng: games/<game-id>/
│   ├── lib/                 # Tiện ích (soundEngine.ts, calendar.ts)
│   └── pages/               # Route pages (HomePage, PassPage, HostPage, LoginPage, PlayPage)
└── tests/                   # Unit & security tests (Vitest)
```

### Nguyên tắc tổ chức code

- **Code trong `shared/` phải thuần TypeScript** (không import `window`, `document`, React, hay API chỉ có trên Node).
- **Tập trung copy tiếng Việt** trong `src/config/teaserContent.ts` và cấu hình sự kiện trong `shared/event.ts` thay vì hardcode rải rác trong component.
- **Cô lập từng Minigame:** mỗi game đặt gọn trong `src/features/games/<game-id>/` và `convex/games/<game-id>.ts` để nhiều người code song song không bị conflict Git; mọi thay đổi điểm phải ghi log qua `scoreLogs` và cập nhật `players.score`.
- Mọi thay đổi schema hoặc hàm trong `convex/` phải khai báo validator `v.*` chặt chẽ và giữ tương thích ngược với dữ liệu `players` đang có trên Production.

---

## 4. Quy chuẩn UI / UX

- **Phong cách:** Nền tối obsidian (`#070709`), điểm nhấn đỏ laser (`#e11d2a`) và 4 màu chất bài (`spade`, `heart`, `club`, `diamond`).
- **Font chữ:** `Chakra Petch` (`font-display`) cho tiêu đề/số kỹ thuật, `Be Vietnam Pro` (`font-sans`) cho nội dung tiếng Việt.
- **Chống cắt dấu tiếng Việt:** Các tiêu đề dùng `bg-clip-text text-transparent` **luôn phải có** `py-1` và `leading-[1.25]` (hoặc tối thiểu `leading-[1.2]`) để không bị cắt dấu `Ấ`, `Ữ`, `Ệ`, `Ế`.
- **Responsive:** Ưu tiên hiển thị tốt trên cả mobile (`360px+`) và màn hình laptop phổ thông (hạn chế phải scroll ở các màn hình chính như `/pass`).

---

## 5. Quy trình Git & Kiểm tra trước khi Commit / PR

1. **Quy ước đặt tên Nhánh Git (BẮT BUỘC để Skill Code Review tự map đúng Requirement):**
   - Luôn tách nhánh mới từ `develop` theo mẫu **`feature/<task-id>-<mo-ta-ngan>`** hoặc **`fix/<task-id>-<mo-ta-ngan>`**, trong đó `<task-id>` lấy đúng từ sheet `07_DEV_PLAN` trong `specs/TOLO_The_New_Deal_Spec.xlsx`:
     - `m1` → `00_MASTER_OVERVIEW` (`SYS_*`) + `05_DATA_ASSETS` (vd: `feature/m1-core-engine`)
     - `m2` → `00_MASTER_OVERVIEW` (Shell & Shared Stage Flows, vd: `feature/m2-shell-stage-flows`)
     - `m3` → `00_MASTER_OVERVIEW` (`WAITING_CHECKIN`, vd: `feature/m3-checkin-seed`)
     - `f1` → `01_VONG1_BICH` + `05_DATA_ASSETS` (vd: `feature/f1-round1-bich`)
     - `f2` → `02_VONG2_CHUON` (vd: `feature/f2-round2-chuon`)
     - `f3` → `03_VONG3_RO` + `05_DATA_ASSETS` (vd: `feature/f3-round3-ro`)
     - `f4` → `04_VONG4_CO` + `00_MASTER_OVERVIEW` (`FINAL_REVEAL`, vd: `feature/f4-round4-final`)
     - `f5` → `05_DATA_ASSETS` & QA (vd: `feature/f5-assets-qa`)
   - Mở PR vào **`develop`** để test trên `https://tolo-nyp-2027-test.vercel.app`.
   - Sau khi test ổn mới mở PR từ **`develop` → `main`** để lên Production.
2. **Lệnh kiểm tra bắt buộc (TỰ ĐỘNG CHẠY ngay sau khi hoàn tất chỉnh sửa — TRƯỚC KHI báo xong, hỏi user có push hay không, hoặc chạy `git push` / tạo PR):**

   ```bash
   npm run format
   npm run lint
   npm run typecheck
   npm test
   npm run test:e2e
   npm run build
   ```

3. **Quy tắc bắt buộc về Testing (Unit + E2E):**
   - **Unit test (`tests/`):** Khi thêm/sửa logic xử lý (thuật toán Poker, tính điểm, validation, chống gian lận, phân quyền, Deck), **bắt buộc** viết kèm unit test bằng Vitest.
   - **E2E test (`e2e/` — Playwright):** Khi thêm/sửa bất kỳ **giao diện hoặc luồng người dùng** nào (Check-in, Vòng 1–4, `/led`, `/game`, `/admin`, form đăng ký, `/pass`), **bắt buộc** viết/cập nhật E2E test tương ứng trong `e2e/` và chạy **`npm run test:e2e` pass 100%** trước khi báo xong hoặc push lên GitHub. _(Không được báo sẵn sàng push hoặc push code khi E2E đang đỏ hoặc bị skip)._
4. **Quy tắc bắt buộc về AI Code Review (TỰ ĐỘNG CHẠY không cần user nhắc):**
   - **Ngay sau khi hoàn tất chỉnh sửa** (trước khi báo hoàn thành, trước khi hỏi user có push/tạo PR không, và chắc chắn trước khi chạy `git push` / `gh pr create`), **bắt buộc tự động chạy** skill **`.agents/skills/code-review/SKILL.md`** rà soát toàn bộ thay đổi (`git diff develop...HEAD` + thay đổi local) qua đủ 6 pass (Pass 0 Spec Excel → Pass 5 Tests).
   - **Cấm** hỏi user _"có muốn push / mở PR không?"_ khi chưa chạy xong cả mục 2 (gồm E2E) và mục 4 (Code Review 6 pass) kèm báo cáo kết quả trong câu trả lời.
   - Nếu phát hiện bất kỳ lỗi **🔴 CRITICAL** hoặc **🟡 WARNING** nào → **tự dừng lại, fix triệt để**, chạy lại toàn bộ mục 2 (gồm `npm run test:e2e`) và xác nhận 0 lỗi trước khi báo **APPROVED FOR PUSH** hoặc thực hiện `git push` / tạo PR.
5. **Giao tiếp & Commit message:** viết rõ ràng, ngắn gọn theo chuẩn Conventional Commits (`feat:`, `fix:`, `chore:`, `refactor:`, `test:`).

---

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
