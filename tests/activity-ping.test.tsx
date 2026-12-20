// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
const render = (el: React.ReactElement) => { root = createRoot(document.createElement('div')); act(() => root!.render(el)); };
const cleanup = () => { act(() => root?.unmount()); root = null; };

const rpc = vi.fn(() => Promise.resolve({ error: null }));
let session: object | null = null;
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    rpc,
    auth: {
      getSession: () => Promise.resolve({ data: { session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  }),
}));

import ActivityPing, { PING_MS } from '@/components/site/ActivityPing';

describe('ActivityPing', () => {
  beforeEach(() => { rpc.mockClear(); vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('ไม่ได้เข้าสู่ระบบ → ไม่ส่งสัญญาณ', async () => {
    session = null;
    render(<ActivityPing />);
    await vi.advanceTimersByTimeAsync(PING_MS * 2);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('เข้าสู่ระบบ → ส่งทันที แล้วส่งซ้ำทุก 2 นาที', async () => {
    session = { user: { id: 'u1' } };
    render(<ActivityPing />);
    await vi.advanceTimersByTimeAsync(0);
    expect(rpc).toHaveBeenCalledWith('touch_activity');
    expect(rpc).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(PING_MS);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
