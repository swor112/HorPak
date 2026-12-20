import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { timeoutFetch, SUPABASE_TIMEOUT_MS } from '@/lib/supabase/timeout-fetch';

// fetch ปลอมที่ค้างจนกว่าจะถูกยกเลิก (จำลอง Supabase ไม่ตอบ)
const hanging = vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
  new Promise<Response>((_res, rej) => init?.signal?.addEventListener('abort', () => rej(init.signal!.reason))));

afterEach(() => vi.unstubAllGlobals());

describe('timeoutFetch: Supabase ค้างต้องไม่ทำให้หน้าเว็บค้าง', () => {
  it('ยกเลิกคำขอเมื่อเกินเวลา', async () => {
    vi.stubGlobal('fetch', hanging);
    await expect(timeoutFetch(20)('https://x.test')).rejects.toThrow();
  });

  it('ยังยกเลิกตาม signal เดิมของผู้เรียกได้', async () => {
    vi.stubGlobal('fetch', hanging);
    const ac = new AbortController();
    const p = timeoutFetch(60_000)('https://x.test', { signal: ac.signal });
    ac.abort();
    await expect(p).rejects.toThrow();
  });

  it('ตอบทันเวลา = ได้ผลตามปกติ', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('ok')));
    expect(await (await timeoutFetch()('https://x.test')).text()).toBe('ok');
    expect(SUPABASE_TIMEOUT_MS).toBeLessThanOrEqual(15_000);
  });

  it('ตัวเชื่อม Supabase ฝั่งเซิร์ฟเวอร์ทุกตัวใช้ fetch ที่มีเวลาจำกัด', () => {
    for (const f of ['lib/supabase/server.ts', 'lib/public-cache.ts', 'proxy.ts'])
      expect(readFileSync(f, 'utf8'), f).toMatch(/global:\s*\{\s*fetch:\s*timeoutFetch\(/);
  });
});
