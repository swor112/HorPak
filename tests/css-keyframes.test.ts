import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('ชื่อ @keyframes ไม่ซ้ำ (ชื่อซ้ำ ตัวหลังทับตัวแรก แอนิเมชันเพี้ยน)', () => {
  const css = ['app/globals.css', 'app/partner.css'].map((f) => readFileSync(f, 'utf8')).join('\n');
  const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
});
