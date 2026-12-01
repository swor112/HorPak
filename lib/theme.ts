/** หน้าตาเว็บที่แอดมินแก้ได้ (ตาราง site_theme) · null = ใช้ค่าเริ่มต้นด้านล่าง */
export type SiteTheme = {
  primary_color: string;
  hero_title: string | null;
  hero_sub: string | null;
  hero_path: string | null;
};

export const DEFAULT_THEME = {
  color: '#1a5fd0',
  title: 'หาหอพักง่ายๆ ใกล้ มมส. และในเมืองมหาสารคาม',
  sub: 'มีทั้งห้องว่างจากเจ้าของหอ และห้องที่รุ่นพี่ขายต่อสัญญา ดูค่าน้ำ ค่าไฟ เงินประกันได้เลยไม่ต้องทักถาม',
  hero: '/hero.jpg',
};

/** สีที่เลือกได้เร็ว (ทุกสีอ่านตัวหนังสือสีขาวบนปุ่มได้ชัด) */
export const COLOR_PRESETS = [
  { name: 'น้ำเงิน', hex: '#1a5fd0' },
  { name: 'เขียว', hex: '#15803d' },
  { name: 'เขียวน้ำทะเล', hex: '#0f766e' },
  { name: 'ม่วง', hex: '#6d28d9' },
  { name: 'ชมพู', hex: '#be185d' },
  { name: 'แดง', hex: '#c62828' },
  { name: 'ส้ม', hex: '#c2410c' },
  { name: 'น้ำตาล', hex: '#8a5a2b' },
  { name: 'เทาเข้ม', hex: '#374151' },
];

export const MAX_TITLE = 80;
export const MAX_SUB = 200;

export const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s);
export const isHeroPath = (s: string) => /^site\/hero-[0-9]{10,16}\.(jpg|png|webp)$/.test(s);

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
/** ผสมสีกับขาว (t>0) หรือดำ (t<0) */
export const shade = (hex: string, t: number) =>
  toHex(rgb(hex).map((v) => (t >= 0 ? v + (255 - v) * t : v * (1 + t))));

const lum = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** ความต่างของสีกับตัวหนังสือสีขาว (ควรได้ 4.5 ขึ้นไป) */
export const contrastWithWhite = (hex: string) => 1.05 / (lum(hex) + 0.05);

export const heroUrl = (path: string | null) =>
  path && isHeroPath(path)
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/site-assets/${path}`
    : DEFAULT_THEME.hero;

/** CSS ที่ใส่ทับค่าสีและรูปเริ่มต้นใน globals.css · ค่าทุกตัวผ่านการตรวจรูปแบบแล้ว จึงไม่มีอะไรแปลกปลอมหลุดเข้า CSS */
export function themeCss(t: SiteTheme | null) {
  if (!t) return '';
  const parts: string[] = [];
  const c = t.primary_color.toLowerCase();
  if (isHex(c) && c !== DEFAULT_THEME.color) {
    parts.push(
      `--p:light-dark(${c},${shade(c, 0.35)})`,
      `--pd:light-dark(${shade(c, -0.18)},${shade(c, 0.5)})`,
      `--hero:${shade(c, -0.45)}`,
    );
  }
  if (t.hero_path && isHeroPath(t.hero_path)) parts.push(`--hero-img:url("${heroUrl(t.hero_path)}")`);
  return parts.length ? `:root{${parts.join(';')}}` : '';
}
