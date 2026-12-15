# HANDOFF — PUP PAP AI (`toolsstore`)

อัปเดตล่าสุด: **15 ธันวาคม 2569 (2026-12-15)**  
Repository: `https://github.com/nilmat2007/aisalerpro.git`  
Production URL: `https://puppapai.vercel.app/`  
Branch หลัก: `main` (commit ล่าสุดก่อนไฟล์นี้: `c37c432`)  
Tech Stack: Next.js 16.3.2 (Turbopack), React 19, TypeScript, Tailwind CSS, Supabase (Auth / Postgres / Storage), Vitest

---

## 1. วิธีเริ่มต้นพัฒนาต่อบนเครื่องใหม่

```bash
git checkout main
git pull origin main
npm install
```

> **สำคัญก่อนรัน:**
> 1. คัดลอกไฟล์ `.env.local` จากเครื่องเดิมมาวางที่ root ของโปรเจกต์ (ไม่ได้ push ขึ้น GitHub เพื่อความปลอดภัย)
> 2. ไฟล์สำรองก่อนรัน DB Migration (`scripts/migrations/rollback/*.json`) เก็บไว้เฉพาะเครื่องที่รัน `--apply` เพราะมีข้อมูลจากตาราง `tools` (กันออกจาก Git ผ่าน `.gitignore` แล้ว)
> 3. **Vercel Preview และ Local Dev ใช้ Supabase ตัวเดียวกับ Production** — ห้ามรันสคริปต์ migration แบบ `--apply` หรือส่งออเดอร์/สลิปจริงโดยไม่ตั้งใจ ให้ใช้ `--dry-run` เสมอ

### คำสั่งตรวจสอบคุณภาพ (ต้องผ่านทั้งหมดก่อน merge/push)
```bash
npx tsc --noEmit
npm test                # 16 test files (179 tests) — ไม่ต้องใส่ flag เพิ่ม
npm run test:security   # 3 test files (51 security tests)
npm run build           # Next.js production build
```

---

## 2. สรุปสิ่งที่ทำเสร็จและขึ้น Production แล้ว

### 2.1 โฟลว์ชำระเงิน QR-First & Late-Slip Review (`b9f1769`)
- ปรับ `/checkout/[slug]` ให้ลูกค้าเปิดมาเจอ **PromptPay QR จ่ายเงินได้ทันที** (ข้ามขั้นตอนสรุปซ้ำซ้อน) แล้วค่อยให้ล็อกอินด้วย Gmail ตอนกดแนบสลิป พร้อมจำสินค้าที่เลือกไว้กลับมาหน้าแนบสลิปเดิม
- เพิ่มคำแนะนำหน้า `/login` เมื่อเปิดผ่าน In-App Browser (LINE / Facebook Messenger) ให้แตะเมนู `⋮` → "เปิดในเบราว์เซอร์" (Chrome/Safari) เพื่อให้ Google Login ผ่าน
- ปรับกฎตรวจสลิปที่โอนเกิน 30 นาทีแต่ไม่เกิน 24 ชม. (และผ่านเกณฑ์ข้ออื่นครบ) ให้ส่งเข้าสถานะ **"รอตรวจ" พร้อมแจ้งแอดมินทาง Telegram** แทนการปฏิเสธอัตโนมัติทันที

### 2.2 ยกเครื่อง UI/UX, ความเร็วมือถือ, SEO/OG และคอนทราสต์ (Phases 1–6, merged ใน `f7883a6`)
- **Phase 1 — Mobile Header (`2e7e1ec`)**: แก้ Header หน้า `/courses` และ `/flow-tools` ที่โลโก้/เมนูแตกซ้อนทับกันบนมือถือ 390px มาใช้โครงสร้าง 2 แถว responsive (เฉพาะแถวบน sticky แถวทางลัดเลื่อนไปกับหน้า) และเพิ่มความสูงปุ่มสลับธีมให้กดง่าย
- **Phase 2 — Bottom Floating Dock (`f0ddee2`)**: รวมแบนเนอร์คุกกี้ PDPA + แถบโปรเหมา ฿999 ไว้ในคอนเทนเนอร์ `BottomFloatingDock` เดียว (`flex-col`, `pointer-events-none`/`auto`, รองรับ `safe-area-inset-bottom`, เพิ่ม fallback แสดงแถบโปรแม้ลูกค้าไม่กดคุกกี้), ซ่อนแถบโปรบน `/checkout` และ `/login`, และแก้ไม่ให้ guest ยิง `/api/my-tools` จนเกิด 401 ใน console
- **Phase 3 & 3b — Mobile Performance (`41cca21`, `8aa8122`, `89b19e2`, `c8fb87c`)**:
  - Hero หน้า `/` และ `/courses` เรนเดอร์เป็น `<img>` เดี่ยวๆ (`fetchPriority="high"`) ไม่ mount `<video>` จนกว่าผู้ใช้แตะเล่น
  - แปลงรูปคู่มือ `public/images/guide-*` เป็น WebP + ใส่ `width`/`height`/`loading="lazy"` + บีบอัดรูปฝั่ง client ตอนแอดมินอัปโหลดแบบรักษา PNG alpha และ EXIF orientation
  - หยุด animation นอก viewport, ปิด decorative infinite animation บนมือถือ (เคารพ `prefers-reduced-motion`), ลด `backdrop-filter` บนมือถือ, `dynamic()` import คอมโพเนนต์ใต้จอ
  - ดึงข้อมูลคู่มือ `/tool/[slug]` ฝั่ง SSR ด้วย React `cache()` + sanitize ไม่ให้ฟิลด์ลับ (`flow_url`, `password`, `demo_video_url`, `guide_drive_url`) หลุดให้ guest พร้อมเทสต์แยก guest vs member
  - หน้า `/checkout/[slug]` ส่ง `tools` จาก SSR, lazy-import `jsqr` เฉพาะตอนแนบสลิป, และ preload รูป PromptPay QR
  - **ผลวัด Lighthouse มือถือ (local 3-run median, baseline → หลังแก้):**
    - `/` : Performance **44 → 86**, LCP `19.75s → 2.90s`, ขนาดหน้า `16.3 → 1.5 MB`
    - `/courses` : Performance **56 → 81**, LCP `4.80s → 3.69s`, ขนาดหน้า `10.0 → 1.2 MB`
    - `/tool/puppap-drama` : Performance **46 → 71**, LCP `16.03s → 4.62s`, ขนาดหน้า `10.2 → 1.3 MB`
    - `/checkout/tiktok-ai-affiliate` : Performance **58 → 80**, LCP `4.87s → 3.05s`, ขนาดหน้า `9.8 → 0.5 MB`
- **Phase 4 — Checkout Mobile Above-the-Fold (`9db8770`)**: เพิ่มโลโก้ PUP PAP AI + `<h1>`, ย่อกล่องลูกค้าเก่าและสรุปสินค้าเหลือแถวเดียว (รูป 56px), ย้าย upsell เหมา ฿999 ลงใต้ QR แบบกดกางได้ (เลือกแล้วเปลี่ยนยอดและ QR เป็น ฿999 ถูกต้อง) ทำให้เห็น QR เต็มในจอแรกที่ 390×844
- **Phase 5 — Home Hero & Structured Drama Copy (`08b69c1`)**:
  - หน้าแรกย่อโลโก้ Hero + เปลี่ยนปุ่มหลักเป็น `"🎓 สมัครคอร์ส AI ปักตะกร้า ฿159 →"` ลิงก์ไป `/courses` (ปุ่มรองเป็นเข้าสู่ระบบ) ให้ข้อเสนอ ฿159 โผล่ในจอแรก 390×844
  - `ToolGuideClient.tsx` รองรับการแสดง `description` แบบประโยคนำ 1 บรรทัด + bullet list (พร้อม fallback สำหรับย่อหน้าเดียว)
  - รัน DB migration (`scripts/migrations/phase5-drama-copy.mjs --apply`) อัปเดตชื่อ `puppap-drama` เป็น `"PUP PAP DRAMA — สตูดิโอสร้างละครสั้น AI"` และคำอธิบายแบบ bullet 4 ข้อบน Production แล้ว
- **Phase 6 — SEO/OG, Lesson Count 23, Dark Mode Contrast (`3b61a5a`, `a770359`)**:
  - รวมค่าคงที่ `COURSE_LESSON_COUNT = 23` ใน `src/lib/course-bundle.ts` (คง `(22 วิ)` / `0:22` ของวิดีโอไว้ครบ) + รัน DB migration (`scripts/migrations/phase6-lesson-count-23.mjs --apply`) และสแกนครบ 19 ตารางใน Supabase ยืนยันเหลือ `"22 บท"` = 0
  - แยก `title`/`description`/`openGraph` ทุกหน้า, ตั้ง `robots: noindex` สำหรับ `/login` และ `/checkout`, ทำ Dynamic 1200×630 Thai OG Images (`opengraph-image.tsx` โหลดฟอนต์ Prompt), ตัด meta description ของ `/tool/[slug]` ให้เป็นบรรทัดเดียวไม่เกิน ~155 ตัวอักษร
  - เพิ่ม CSS variable `--accent-text` (light `#A82D24`, dark `#F87171`) ให้คอนทราสต์ข้อความ/ป้ายโหมดมืดผ่าน WCAG AA (≥ 4.5:1)
- **Tablet/iPad UI Fix (`636d5fd`)**: แก้หัวข้อ CTA ใน `DramaOutputShowcase.tsx` ที่ถูกบีบแนวตั้งเป็นคำละบรรทัดบนหน้าจอ iPad (1024px)

### 2.3 อัปเกรดวิดีโอสาธิต `/tool/puppap-drama` เป็น Native HTML5 Player (`c37c432`)
- แปลงคลิปต้นฉบับ `.mov` (`129.46 MB`, HEVC 1080p) เป็น **720p H.264 Fast-Start MP4 (`24.94 MB`, ลดขนาด 80.7%, `-movflags +faststart`)** อัปโหลดขึ้น Supabase Storage bucket `tool-images` (`walkthroughs/puppap-drama-demo-720p.mp4`) และยืนยัน HTTP `206 Partial Content` Range streaming
- สร้างภาพปก 16:9 คมชัดไว้ที่ `public/images/walkthrough-puppap-drama-poster.webp`
- อัปเกรด `src/components/ToolDemoWalkthroughVideo.tsx`:
  - คง Click-to-Play Facade (0 bytes ก่อนกดเล่น)
  - แตะ 1 ครั้ง mount Native HTML5 `<video controls playsInline preload="metadata">` (ไม่มี Google Drive iframe แล้ว)
  - ย้ายปุ่มควบคุมลง **ใต้กรอบวิดีโอ** (ไม่บังภาพ/ไม่ทับแถบ native, ทุกปุ่มสูง 44px): ปุ่มหลัก **"ขยายเต็มจอแนวนอน"** (`video.webkitEnterFullscreen()` บน iPhone/iOS Safari + `video.requestFullscreen()` & landscape lock บน Android/Desktop), `-10 วิ`, `+10 วิ`, `ความเร็ว 1x/1.25x/1.5x`
  - **ไม่มีปุ่มข้ามตอน (Chapter Chips)** ตามความต้องการเจ้าของร้านที่อยากให้ผู้ชมดูต่อเนื่องตั้งแต่ต้นจนจบ
  - เชื่อม Mutual Exclusion (`puppap-media-active`) หยุดเสียงสลับกับวิดีโอตัวอย่างละคร 8 แนวด้านล่างอัตโนมัติ
  - ตรวจรับจริงด้วย Playwright `390×844` (light & dark, ก่อน/หลังแตะเล่น) และตรวจยืนยันบน Production เรียบร้อย

### 2.4 เพิ่มวิดีโอสอนใช้งาน PUP PAP DRAMA 3 คลิป (เฉพาะสมาชิกที่ปลดล็อก — Private Storage + Signed URL)
- แปลง 3 คลิปสอนใช้งานเป็น **720p H.264 Fast-Start MP4** + ภาพปก 16:9 WebP และอัปโหลดขึ้น **Private Supabase Storage Bucket (`member-tutorials`, `public: false`)**:
  - คลิปที่ 1 (`2:02 นาที · HD 16:9`, 9.22 MB): *"คลิปที่ 1: วิธีสร้างและล็อกหน้าตัวละครให้เป็นเอกลักษณ์ ไม่หน้าเหมือนกัน (Unique Face)"* (`puppap-drama/tutorial-1-720p.mp4`)
  - คลิปที่ 2 (`4:24 นาที · HD 16:9`, 17.64 MB): *"คลิปที่ 2: สอนสร้างละครสั้น AI เรื่องแรกจนจบครบทุกขั้นตอน"* (`puppap-drama/tutorial-2-720p.mp4`)
  - คลิปที่ 3 (`1:52 นาที · HD 16:9`, 6.41 MB): *"คลิปที่ 3: วิธีสร้างภาพปก / โปสเตอร์ละครสั้นให้ดึงดูดสายตา (Cover Poster)"* (`puppap-drama/tutorial-3-720p.mp4`)
  - ยืนยันแล้วว่า Public URL ถูกบล็อก HTTP `400` และ Signed URL สตรีมแบบ HTTP `206 Partial Content` (`video/mp4`)
- รัน DB Migration (`scripts/migrations/puppap-drama-member-tutorials.mjs --apply`) อัปเดต `tools.features.tutorial_videos` บน `puppap-drama` (เก็บเฉพาะ path ใน Private Bucket ไม่มี Google Drive ID ในโค้ด/Git)
- เพิ่มระบบสิทธิ์และการออก Signed URL ฝั่ง Server:
  - `src/lib/tool-access.ts` (`resolveUserToolAccess`), `src/lib/member-tutorial-videos.ts` (`resolveMemberTutorialVideos` ออก Signed URL อายุ 1 ชม. ใน 1 roundtrip เฉพาะ `hasFullAccess === true`)
  - `src/lib/sanitize-tool.ts`: ตัด `storage_bucket`/`storage_path`/`poster_path`/`url` ออกจาก `features.tutorial_videos` เสมอ + ป้องกัน `/admin/tools` เขียนทับผ่าน `mergePreservedSensitiveToolFields()`
  - `POST /api/tools/[id]/tutorial-videos/refresh` (`Cache-Control: no-store`) ต่ออายุ Signed URL อัตโนมัติกรณีเปิดหน้าค้างเกิน 1 ชม. และอัปเดต `POST /api/verify-password` ให้คืน `tutorial_videos` ทันทีเมื่อปลดล็อกสำเร็จ
- เพิ่ม `src/components/MemberTutorialVideosSection.tsx` ในโซน `#tutorial-video-section` เหนือขั้นตอนที่ 1–6:
  - **Guest / Trial:** แสดงกล่องล็อก 🔒 รายการ 2 คลิป + ปุ่มสั่งซื้อ (0 URL/path หลุดใน HTML และ `/api/tools`)
  - **สมาชิกที่ปลดล็อกแล้ว:** แถบสลับ 2 ตอน + Click-to-Play Facade + Native HTML5 `<video>` + ลายน้ำอีเมล + แถบควบคุมใต้กรอบ (`ขยายเต็มจอแนวนอน`, `-10 วิ`, `+10 วิ`, `ความเร็ว 1x/1.25x/1.5x`, `ดูคลิปถัดไป`) + Mutual Exclusion (`puppap-media-active`)
- ลบ shebang ออกจาก `scripts/backfill-course-bundle.mjs` เพื่อแก้ Windows CRLF ตอน Vitest import

---

## 3. ปัญหาที่เจอ & ข้อควรระวังทางเทคนิค (Lessons Learned)

1. **Google Drive `/preview` iframe มีปัญหาหนักบน iOS WebKit (iPhone / LINE / Facebook In-App Browser)**:
   - แสดงแถบ scrubber ยักษ์เพี้ยนบังด้านบน, กดเต็มจอไม่ได้จริง (ติดแถบเว็บครอบ), ต้องแตะ 2 จังหวะ และเสี่ยงโควตา Google Drive เต็ม
   - **แนวทางมาตรฐานใหม่:** วิดีโอหน้าขายสาธารณะให้แปลงเป็น 720p H.264 `-movflags +faststart` MP4 โฮสต์บน Supabase Storage (หรือ Cloudflare R2/Stream หากอนาคตทราฟฟิกสูงมาก) + Native HTML5 `<video>` พร้อม `webkitEnterFullscreen()`
2. **Windows CRLF + Shebang ในไฟล์ `.mjs` ที่ถูก import ใน Vitest**:
   - หากไฟล์ `.mjs` มี `#!/usr/bin/env node` บรรทัดแรกและถูก git checkout เป็น `\r\n` บน Windows ตัว Vitest/Vite จะพัง `SyntaxError: Invalid or unexpected token` ตอน import
   - **แก้แล้ว:** ลบ shebang ออกจาก `scripts/migrations/phase5-drama-copy.mjs` และ `phase6-lesson-count-23.mjs` (รันผ่าน `node scripts/migrations/...` แทน)
3. **Event Schema ของ `puppap-media-active` ต่างกันในโค้ดเดิม**:
   - `DramaOutputShowcase.tsx` ใช้ `detail: { id: 'drama-showcase' }` ส่วน `CourseHeroVideo.tsx` และ `Lesson21PreviewPlayer.tsx` ใช้ `detail: { playerId: '...', action }`
   - คอมโพเนนต์วิดีโอใหม่ต้อง dispatch ทั้ง `id` และ `playerId` และรับฟัง `detail?.id || detail?.playerId` (ทำไว้แล้วใน `ToolDemoWalkthroughVideo.tsx`)
4. **ความปลอดภัย SSR ของ `/tool/[slug]`**:
   - ใช้ `export const dynamic = 'force-dynamic'` เพื่อไม่ให้ข้อมูลของสมาชิก (flow_url / tutorial_video_url) ถูก cache ไปโผล่ให้ guest — ห้ามตั้ง `Cache-Control: public` บน route นี้
5. **หมายเหตุสภาพแวดล้อม Windows**:
   - PowerShell 5.1 ไม่รองรับ `&&` ให้ใช้ `; if ($LASTEXITCODE -eq 0) { ... }`
   - หากเขียนสคริปต์ Node/Playwright ที่ spawn `next start` ให้ใช้ `stdio: 'inherit'` และ `taskkill /PID <pid> /T /F` ใน `finally` เพื่อกัน pipe buffer deadlock

---

## 4. งานที่ต้องทำต่อ (Next Tasks / Backlog)

### 4.1 ตรวจรับบนมือถือจริง (Priority สูงสุด — ทำได้เลยบน Production)
- [ ] **ทดสอบคลิปสอนใช้งานเฉพาะสมาชิก 3 คลิปบน `/tool/puppap-drama` (ล็อกอินบัญชีที่มีสิทธิ์ vs Incognito)**:
  - Guest/Incognito: เห็นกล่องล็อก 🔒 3 คลิป + ปุ่มสั่งซื้อ (ไม่มีวิดีโอเล่นได้)
  - สมาชิกที่ปลดล็อกแล้ว: กดปุ่มทางลัด "🎬 ดูคลิปสอนใช้งาน (3 คลิป) ↓" → สลับดูคลิปที่ 1 → 2 → 3, กด "ขยายเต็มจอแนวนอน" บน iPhone, และทดสอบเสียงหยุดสลับกับคลิปสาธิต 6 นาทีด้านบน
- [ ] **ทดสอบคลิปสาธิต `/tool/puppap-drama` บน iPhone จริง** (ทั้ง Safari และแชท Facebook/LINE):
  - แตะปุ่มเล่น → วิดีโอเล่นทันทีไม่มีแถบยักษ์บัง
  - กดปุ่ม **"ขยายเต็มจอแนวนอน"** → เต็มจอ native iOS หมุนแนวนอนอ่านข้อความโปรแกรมชัด
  - ทดสอบปุ่ม `-10 วิ`, `+10 วิ`, `ความเร็ว 1.25x/1.5x` และทดสอบเลื่อนลงไปกดเล่นคลิปตัวอย่างละคร 8 แนวว่าเสียงหยุดสลับกันถูกต้อง
- [ ] **สแกน PromptPay QR ด้วยแอปธนาคารจริงทั้ง 2 ยอด (`฿159` และ `฿999`)**:
  - เปิด `/checkout/tiktok-ai-affiliate` สแกน QR ฿159 ดูยอด+ชื่อผู้รับบนหน้ายืนยันแอปธนาคาร (ไม่ต้องโอนจริง)
  - กดกางแถบ upsell เลือกเหมา ฿999 แล้วสแกน QR ใหม่ ตรวจว่ายอดเปลี่ยนเป็น ฿999 ถูกต้อง
- [ ] **ทดสอบผ่าน LINE & Facebook In-App Browser**:
  - ตรวจ Header, แบนเนอร์คุกกี้ + แถบโปร, และข้อความแนะนำเปิดใน Chrome/Safari หน้า `/login`

### 4.2 งานพัฒนาต่อ (Backlog ตามลำดับความคุ้มค่า)
1. **ยืนยัน bullet ข้อที่ 5 ของ `puppap-drama` (เรื่อง "ส่งไม้ต่อข้ามอีเมลฟรี 50 เครดิต")**:
   - ปัจจุบันใน DB ใช้เฉพาะ 4 bullet ที่ยืนยันแล้ว รอเจ้าของร้านยืนยันคำอธิบายภาษาลูกค้าว่าฟีเจอร์นี้ทำอะไรให้ชัดเจนก่อนเพิ่มเข้า DB (ดูหมายเหตุใน `scripts/migrations/phase5-drama-copy.mjs`)
2. **เปิด Vercel Speed Insights / Real-User Monitoring (RUM)**:
   - เก็บค่า LCP / INP จากมือถือลูกค้าจริงบนเน็ต 4G/5G ไทย (ตัวเลข Lighthouse รอบก่อนวัดบนเครื่อง local TTFB ~25ms) แล้วใช้ข้อมูลจริงตัดสินว่าจำเป็นต้องทำ Performance Phase 3c เพิ่มหรือไม่
3. **ปรับคำอธิบายเครื่องมือตัวอื่นๆ ใน `/tool/*` เป็นภาษาลูกค้า (Lead + Bullets)**:
   - โค้ด UI (`ToolGuideClient.tsx` + `src/lib/tool-description.ts`) รองรับรูปแบบประโยคนำ + `- bullet` เรียบร้อยแล้ว สามารถทยอยอัปเดตข้อความเครื่องมืออื่นใน DB ให้สั้นกระชับเหมือน `puppap-drama` ได้ทันที
4. **ขยาย Native HTML5 Player ไปหน้าเครื่องมืออื่น (ถ้ามีคลิปสาธิตก่อนซื้อ)**:
   - เพียงแปลงเป็น 720p Fast-Start MP4 อัปขึ้น Supabase Storage แล้วเพิ่ม config ใน `TOOL_DEMO_WALKTHROUGHS` ใน `src/components/ToolDemoWalkthroughVideo.tsx`
5. **Phase 7 (Optional UX Polish)**:
   - ลดความยาวหน้าแรกบนมือถือ (ตัดการ์ดสินค้าที่ซ้ำซ้อนกันในหลายส่วน)
   - พิจารณาทำ Header หน้า `/tool/*` ให้ sticky สอดคล้องกับหน้าอื่น
   - ตรวจขนาดตัวอักษรป้ายราคาเล็กๆ บนภาพโปสเตอร์แพ็กเหมา
