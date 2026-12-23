import { beforeEach, expect, it, vi } from 'vitest';

let result: () => Promise<{ error: { code: string; message: string } | null }>;
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: () => ({ select: () => ({ limit: () => result() }) }) }) }));
import { GET } from '@/app/api/health/route';

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
const check = async () => { const r = await GET(); return [r.status, await r.text(), r.headers.get('cache-control')]; };

it('ฐานข้อมูลตอบ: 200', async () => { result = async () => ({ error: null }); expect(await check()).toEqual([200, '{"ok":true}', 'no-store']); });
it('ฐานข้อมูลมีปัญหา: 503 และไม่บอกรายละเอียด', async () => {
  result = async () => ({ error: { code: 'X', message: 'secret detail' } }); expect(await check()).toEqual([503, '{"ok":false}', 'no-store']);
  result = async () => { throw new Error('secret detail'); }; expect(await check()).toEqual([503, '{"ok":false}', 'no-store']);
});
