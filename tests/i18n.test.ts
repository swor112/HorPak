import { describe, expect, it } from 'vitest';
import { fixed, isLang, place, REPORT_EN, REVIEW_REPORT_EN, RSTATUS_EN, tr } from '@/lib/i18n';
import { REPORT_REASONS, REPORT_STATUS, REVIEW_REPORT_REASONS } from '@/lib/moderation';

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
  it('has an English label for every report reason (same keys as the database check)', () => {
    expect(Object.keys(REPORT_EN).sort()).toEqual(Object.keys(REPORT_REASONS).sort());
    expect(Object.keys(REVIEW_REPORT_EN).sort()).toEqual(Object.keys(REVIEW_REPORT_REASONS).sort());
    expect(Object.keys(RSTATUS_EN).sort()).toEqual(Object.keys(REPORT_STATUS).sort());
    expect(REPORT_REASONS).toHaveProperty('spam');
  });
});
