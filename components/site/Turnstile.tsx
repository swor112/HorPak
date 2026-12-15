'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

/** Cloudflare Turnstile: กล่อง "ยืนยันว่าไม่ใช่บอท" (ส่วนใหญ่ผ่านเองโดยไม่ต้องคลิก)
 *  ต้องตั้ง NEXT_PUBLIC_TURNSTILE_SITE_KEY · token ใช้ได้ครั้งเดียว อายุ 5 นาที */
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

type TurnstileApi = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: TurnstileApi } }

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<void> | null = null;
function load() {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((ok, fail) => {
    const s = document.createElement('script');
    s.src = SRC; s.async = true;
    s.onload = () => ok();
    s.onerror = () => { loading = null; fail(new Error('turnstile')); };
    document.head.appendChild(s);
  });
  return loading;
}

export type TurnstileHandle = { reset: () => void };

const Turnstile = forwardRef<TurnstileHandle, { action: string; lang: 'th' | 'en'; onToken: (t: string) => void; onError?: () => void }>(
  function Turnstile({ action, lang, onToken, onError }, ref) {
    const box = useRef<HTMLDivElement>(null);
    const id = useRef<string | null>(null);
    const cb = useRef({ onToken, onError });
    cb.current = { onToken, onError };

    useImperativeHandle(ref, () => ({ reset: () => { if (id.current && window.turnstile) window.turnstile.reset(id.current); cb.current.onToken(''); } }), []);

    useEffect(() => {
      let gone = false;
      load().then(() => {
        if (gone || !box.current || !window.turnstile) return;
        id.current = window.turnstile.render(box.current, {
          sitekey: TURNSTILE_SITE_KEY, action, language: lang,
          callback: (t: string) => cb.current.onToken(t),
          'expired-callback': () => cb.current.onToken(''),
          'error-callback': () => { cb.current.onToken(''); cb.current.onError?.(); },
        });
      }).catch(() => cb.current.onError?.());
      return () => { gone = true; if (id.current && window.turnstile) window.turnstile.remove(id.current); id.current = null; };
    }, [action, lang]);

    return <div ref={box} className="turnstile" />;
  },
);

export default Turnstile;
