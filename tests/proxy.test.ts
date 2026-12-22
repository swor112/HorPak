import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Cookies = { setAll: (l: { name: string; value: string; options: object }[], h: Record<string, string>) => void };
let refresh = false; const getUser = vi.fn();
vi.mock('@supabase/ssr', () => ({
  createServerClient: (_u: string, _k: string, o: { cookies: Cookies }) => ({ auth: { getUser: async () => {
    getUser();
    if (refresh) o.cookies.setAll([{ name: 'sb-x', value: 'new', options: {} }], { 'Cache-Control': 'private, no-store' });
  } } }),
}));
import { proxy, config } from '@/proxy';
import { buildCsp } from '@/lib/csp';

const run = (p: string, h = {}) => proxy(new NextRequest(`http://x.test${p}`, { headers: h }));
const nonce = (r: Response) => /script-src 'self' 'nonce-([^']+)' 'strict-dynamic'/.exec(r.headers.get('content-security-policy')!)![1];
beforeEach(() => { refresh = false; getUser.mockClear(); });

it('nonce ใหม่ทุก request · ค่าที่ Next อ่านตรงกับที่เบราว์เซอร์ได้ · ทับค่าที่ผู้ใช้ส่งมา', async () => {
  const a = await run('/', { 'content-security-policy': "script-src 'nonce-evil'" }); const b = await run('/');
  expect(nonce(a)).not.toBe(nonce(b));
  expect(a.headers.get('x-middleware-request-content-security-policy')).toBe(a.headers.get('content-security-policy'));
});
it('ต่ออายุ session: มีคุกกี้ใหม่ ห้ามแคช และ CSP ยังอยู่', async () => {
  refresh = true; const r = await run('/mine');
  expect(r.headers.get('set-cookie')).toContain('sb-x=new');
  expect(r.headers.get('cache-control')).toBe('private, no-store');
  expect(r.headers.get('x-middleware-request-content-security-policy')).toContain(nonce(r));
});
it('/demo ได้ CSP แต่ไม่เรียก Supabase', async () => { nonce(await run('/demo')); expect(getUser).not.toHaveBeenCalled(); });
it('สคริปต์ไม่มี unsafe-inline / unsafe-eval ทุกแบบ', () => {
  for (const c of [buildCsp(), buildCsp('n')]) expect(c.split('; ').find((d) => d.startsWith('script-src'))).not.toMatch(/unsafe/);
});
it('matcher ยกเว้นเฉพาะไฟล์นิ่ง', () => {
  const re = new RegExp(`^${config.matcher[0]}$`);
  for (const p of ['/', '/demo', '/admin', '/p/1', '/robots.txtx']) expect(re.test(p), p).toBe(true);
  for (const p of ['/_next/static/a.js', '/rooms/a.jpg', '/hero.jpg', '/sitemap.xml', '/favicon.ico']) expect(re.test(p), p).toBe(false);
});
