import { describe, expect, it } from 'vitest';
import { fixed, isLang, place, tr } from '@/lib/i18n';

describe('i18n', () => {
  it('picks the right language', () => {
    expect(tr('th')('ไทย', 'Thai')).toBe('ไทย');
    expect(tr('en')('ไทย', 'Thai')).toBe('Thai');
  });
  it('only accepts th/en from the cookie', () => {
    expect(isLang('en')).toBe(true);
    expect(isLang('fr')).toBe(false);
    expect(isLang(undefined)).toBe(false);
  });
  it('translates known places and fixed values, keeps unknown ones', () => {
    expect(place('en', 'ท่าขอนยาง')).toBe('Tha Khon Yang');
    expect(place('th', 'ท่าขอนยาง')).toBe('ท่าขอนยาง');
    expect(place('en', 'ที่ใหม่')).toBe('ที่ใหม่');
    expect(fixed('en', 'เปลี่ยนใจ')).toBe('Changed my mind');
    expect(fixed('en', null)).toBe('');
  });
});
