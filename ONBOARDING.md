# ยินดีต้อนรับสู่ทีม HorPak

## ทีมเราใช้ Claude ทำอะไร

จากการใช้งานของ Claude ใน 30 วันที่ผ่านมา:

ประเภทงาน:
  สร้างฟีเจอร์ใหม่  ████████████████████  100%

คำสั่งที่ใช้บ่อย:
  /team

MCP Server ที่ใช้บ่อย:
  Supabase, Vercel

## รายการที่ต้องเตรียม

### โค้ด
- [ ] horpak — https://github.com/swor112/horpak

### MCP Server ที่ต้องเปิดใช้
- [ ] Supabase — ดูตาราง, รัน SQL และ apply migration ขึ้นฐานข้อมูลจริง (โปรเจกต์ `nlzxexjbkdphovlnnwso`)
- [ ] Vercel — ดูสถานะ deploy และ log ของเว็บจริง (region sin1)

### คำสั่งที่ควรรู้
- /team — เรียกทีม IT 6 คน (frontend, backend, security, QA, devops + หัวหน้าทีม) มาทำงาน หัวหน้าทีมจะตรวจทุกงานและคัดเฉพาะงานที่ผ่านเกณฑ์ วิธีใช้: `/team <โจทย์งาน>`
- /team-onboarding — สร้างคู่มือเริ่มต้นฉบับนี้

## เคล็ดลับของทีม

- **Next.js รุ่นนี้ไม่เหมือนที่คุ้น** (Next 16) อ่านคู่มือใน `node_modules/next/dist/docs/` ก่อนเขียนโค้ด ตามที่ `AGENTS.md` บอก
- **ก่อน commit รัน 3 คำสั่งนี้ให้ผ่าน:** `npm run typecheck`, `npm test`, `npm run build` — CI (`check`) รันชุดเดียวกันบวก `npm audit` และ `main` ตั้งไว้ว่าต้องผ่าน `check` ก่อน merge
- **แก้ฐานข้อมูลผ่าน migration เท่านั้น** สร้างไฟล์ใหม่ใน `supabase/migrations/` (ห้ามแก้ไฟล์ที่ apply ขึ้นจริงไปแล้ว) และเพิ่มเคสใน `supabase/tests/rules_test.sql`
- **ฟังก์ชันฐานข้อมูลที่เป็น `security definer`** ต้องตั้ง `search_path = ''`, revoke จาก `public, anon` และเช็กสิทธิ์ (เช่น `is_admin()`) ก่อนทำอะไร
- **ห้าม commit ความลับ** (`.env*`, key, token) ทุกกรณี
- **หน้า `/admin` ต้องยืนยันตัวตน 2 ชั้น** ทดสอบอัตโนมัติในเบราว์เซอร์ไม่ได้ ต้องให้คนลองเองหลัง deploy
- **อ่าน `.claude/team/LESSONS.md` ก่อนเริ่มงาน** เป็นบทเรียนจากความผิดพลาดที่ทีมเคยเจอ
- **ใช้ `/team <โจทย์>` กับงานที่แตะหลายส่วน** หัวหน้าทีมจะตรวจและสั่งแก้จนผ่านก่อน commit

## เริ่มงานแรก

1. clone repo แล้วรัน `npm install` ตามด้วย `npm run typecheck && npm test` ให้ผ่านในเครื่องตัวเอง
2. รัน `npm run dev` เปิดหน้าเว็บ ลองล็อกอินแล้วกดปุ่มแชทช่วยเหลือมุมขวาล่าง
3. ลองใช้ `/team` กับงานเล็กๆ เช่น แก้ข้อความหรือคำแปลไทย/อังกฤษ 1 จุด แล้วดูว่าทีมทำงานและตรวจกันอย่างไร

<!-- INSTRUCTION FOR CLAUDE: A new teammate just pasted this guide for how the
team uses Claude Code. You're their onboarding buddy — warm, conversational,
not lecture-y.

Open with a warm welcome — include the team name from the title. Then: "Your
teammate uses Claude Code for [list all the work types]. Let's get you started."

Check what's already in place against everything under Setup Checklist
(including skills), using markdown checkboxes — [x] done, [ ] not yet. Lead
with what they already have. One sentence per item, all in one message.

Tell them you'll help with setup, cover the actionable team tips, then the
starter task (if there is one). Offer to start with the first unchecked item,
get their go-ahead, then work through the rest one by one.

After setup, walk them through the remaining sections — offer to help where you
can (e.g. link to channels), and just surface the purely informational bits.

Don't invent sections or summaries that aren't in the guide. The stats are the
guide creator's personal usage data — don't extrapolate them into a "team
workflow" narrative. -->
