import { describe, expect, it } from 'vitest';
import { corsFor, DAILY_LIMIT, isSlipPathOk, overQuota, parseOrigins } from '@/supabase/functions/_shared/guards';

const uid = '11111111-2222-3333-4444-555555555555';
const other = '99999999-8888-7777-6666-555555555555';

describe('isSlipPathOk (edge function slip)', () => {
  it('accepts the path BookingPay.tsx builds', () => {
    // components/site/BookingPay.tsx: `${uid}/booking-${requestId}-${Date.now()}.jpg`
    const requestId = 42;
    expect(isSlipPathOk(`${uid}/booking-${requestId}-${Date.now()}.jpg`, uid)).toBe(true);
    expect(isSlipPathOk(`${uid}/slip.png`, uid)).toBe(true);
    expect(isSlipPathOk(`${uid}/slip.webp`, uid)).toBe(true);
  });

  it('rejects other users, traversal, unsafe types, overlong and non-strings', () => {
    for (const bad of [
      `${other}/booking-1-1.jpg`,
      `${uid}/../${other}/booking-1-1.jpg`,
      `${uid}/..jpg`,
      `${uid}/x/booking-1-1.jpg`,
      `${uid}/evil.svg`,
      `${uid}/evil.html`,
      `${uid}/evil.jpg.html`,
      `${uid}/${'a'.repeat(200)}.jpg`,
      `/${uid}/a.jpg`,
      '',
    ]) {
      expect(isSlipPathOk(bad, uid), bad).toBe(false);
    }
    expect(`${uid}/${'a'.repeat(200)}.jpg`.length).toBeGreaterThan(200);
    expect(isSlipPathOk(123, uid)).toBe(false);
    expect(isSlipPathOk(null, uid)).toBe(false);
    expect(isSlipPathOk(`${uid}/a.jpg`, '')).toBe(false);
  });
});

describe('overQuota (count includes the row just reserved)', () => {
  it('15 passes, 16 is rejected', () => {
    expect(DAILY_LIMIT).toBe(15);
    expect(overQuota(1)).toBe(false);
    expect(overQuota(15)).toBe(false);
    expect(overQuota(16)).toBe(true);
    expect(overQuota(null)).toBe(false);
  });
});

describe('corsFor', () => {
  const allowed = parseOrigins(undefined);

  it('default list is the production site and localhost:3000', () => {
    expect(allowed).toEqual(['https://horsure.com', 'https://www.horsure.com', 'https://horpak-beta.vercel.app', 'http://localhost:3000']);
    expect(parseOrigins(' https://a.example , https://b.example ,')).toEqual(['https://a.example', 'https://b.example']);
  });

  it('listed origin gets its own value', () => {
    expect(corsFor('https://horpak-beta.vercel.app', allowed)['Access-Control-Allow-Origin']).toBe('https://horpak-beta.vercel.app');
    expect(corsFor('https://horsure.com', allowed)['Access-Control-Allow-Origin']).toBe('https://horsure.com');
    expect(corsFor('http://localhost:3000', allowed)['Access-Control-Allow-Origin']).toBe('http://localhost:3000');
  });

  it('unlisted origin never gets an ACAO matching itself, and Vary: Origin is set', () => {
    for (const o of ['https://horsure.com.evil.example', 'https://evil.example', 'https://horpak-beta.vercel.app.evil.example', 'null', '', null]) {
      const h = corsFor(o, allowed);
      expect(h['Access-Control-Allow-Origin']).not.toBe(o);
      expect(h['Access-Control-Allow-Origin']).not.toBe('*');
      expect(h['Vary']).toBe('Origin');
    }
  });

  it('extra headers (pdpa x-cron-key) are appended', () => {
    expect(corsFor(null, allowed, 'x-cron-key')['Access-Control-Allow-Headers']).toMatch(/x-cron-key$/);
  });
});
