# คู่มือทีม IT หอชัวร์ (HorPak) — ทุกคนต้องอ่านก่อนเริ่มงาน

## โปรเจกต์นี้คืออะไร
เว็บรวมหอพัก/ขายต่อสัญญาในมหาสารคาม · Next.js 16 + React 19 + TypeScript 7 + Supabase · deploy Vercel region `sin1`
ลำดับธุรกิจ: สมัคร → ยืนยันตัวตน → แอดมินอนุมัติ → ลงประกาศ → ผู้หาห้องจอง → ค่าจอง 3% → ล็อกห้อง 30 นาที → QR พร้อมเพย์ → แนบสลิป → SlipOK ตรวจ → "ติดจอง" + เห็นเบอร์/LINE → ครบ 48 ชม. ไม่ขอคืนเงิน → "เต็ม"

## แผนที่โค้ด
| ส่วน | ที่อยู่ |
|---|---|
| หน้าเว็บจริง | `app/(site)/**` (account, admin, line, login, mine, p, post, privacy, saved, seller, support, verify, welcome) |
| ต้นแบบเดิม (ไม่ต่อฐานข้อมูล) | `app/demo`, `legacy/`, `prototype/` — **อย่าแก้ถ้าไม่ได้สั่ง** |
| component | `components/site/*` |
| Supabase client | `lib/supabase/server.ts` (`createClient`, `getMe()` → `{sb,user,profile,aal}`), `lib/supabase/client.ts` |
| ชนิดข้อมูล + select | `lib/db.ts` (`Post`, `Room`, `Settings`, `POST_SELECT`) |
| แคชข้อมูลสาธารณะ | `lib/public-cache.ts` (`unstable_cache` + anon client, tags `public`/`posts`/`reviews`/`locks`) · ล้างด้วย `lib/refresh-cache.ts` |
| สองภาษา | `lib/i18n.ts` (`tr(lang)` → `t('ไทย','English')`), `lib/i18n-server.ts` (`getT()`) |
| กติกาเงิน/เวลา | `lib/fees.ts`, `lib/deadline.ts`, ตั้งค่าจริงในตาราง `app_settings` |
| ความปลอดภัยฝั่งเว็บ | `lib/safe-next.ts` (กัน open redirect), `lib/image.ts` (ตรวจหัวไฟล์รูป), `lib/md.tsx` (markdown ปลอดภัย), `next.config.ts` (security headers) |
| ฐานข้อมูล | `supabase/migrations/*.sql` · เทสต์ SQL `supabase/tests/rules_test.sql` (รันใน SQL Editor, จบด้วย ROLLBACK) |
| edge functions (Deno) | `supabase/functions/slip` (SlipOK), `line`, `pdpa` — ใช้ service role, ตั้ง secret ใน Supabase |
| เทสต์ | `tests/*.test.ts(x)` (vitest, alias `@/`) |
| session | `proxy.ts` (Next 16 เปลี่ยน middleware → proxy) |

## Next.js 16 — สิ่งที่ต่างจากที่เคยรู้ (ตรวจแล้วจาก `node_modules/next/dist/docs/`)
- `middleware.ts` → **`proxy.ts`** และฟังก์ชันชื่อ `proxy`
- `cookies()`, `headers()`, `params`, `searchParams` **ต้อง await** ทั้งหมด (แบบ sync ถูกลบแล้ว)
- `revalidateTag(tag)` แบบอาร์กิวเมนต์เดียวเลิกใช้ → ต้องเป็น `revalidateTag(tag, profile)` (โปรเจกต์ใช้ `{ expire: 0 }`) · มี `updateTag` และ `refresh` ใหม่
- Turbopack เป็นค่าเริ่มต้น · `next lint` ถูกลบ · `next build` ไม่ lint ให้
- `next/image`: `images.domains` เลิกใช้ (ใช้ `remotePatterns`), ค่า default ของ `qualities`/`minimumCacheTTL` เปลี่ยน
- Server Action = endpoint POST สาธารณะ ต้องตรวจ auth + สิทธิ์ต่อทรัพยากร **ในทุก action** (การเช็กระดับหน้าไม่คุ้มครอง action)
- ไม่แน่ใจเรื่องไหน → `grep -rn "<คำ>" node_modules/next/dist/docs/` ก่อนเขียน ห้ามเดาจากความจำ

## มาตรฐานของทีม
- คำสั่งตรวจ: `npm run typecheck` · `npm test` · `npm run build` (ไม่มี lint)
- คอมเมนต์ในโค้ดเขียนภาษาไทย สั้น บอก "ทำไม" ตามสไตล์ไฟล์เดิม
- migration ใหม่เท่านั้น ชื่อ `YYYYMMDDHHMMSS_ชื่อ.sql` เวลาใหม่กว่าไฟล์ล่าสุด
- ไม่มี secret ในโค้ด · ไม่ยิงระบบจริง · ไม่ deploy เอง
- รายงานตามจริง: รันไม่ผ่านต้องบอกว่าไม่ผ่าน
