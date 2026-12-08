import { describe, expect, it } from 'vitest';
import { stampDecision } from './school-stamp-choice';

describe('اختيار ختم المدرسة لكل طباعة', () => {
  it('يضيف الختم فقط عند اختياره صراحة', () => {
    expect(stampDecision('with-stamp')).toBe(true);
  });
  it('يطبع بدون ختم عند اختيار بدون ختم حتى بعد طبعة مختومة', () => {
    stampDecision('with-stamp');
    expect(stampDecision('without-stamp')).toBe(false);
  });
  it('إغلاق النافذة يلغي العملية ولا يعني الطباعة دون ختم', () => {
    expect(stampDecision('cancel')).toBeNull();
  });
});
import { sealDecision } from './school-stamp-choice';
describe('إذن إرفاق توقيع المدير', () => {
  it('يرفق التوقيع والختم عند اختيارهما', () => {
    expect(sealDecision({ stamp: true, signature: true }, true)).toEqual({ stamp: true, signature: true });
  });
  it('لا يرفق التوقيع إذا لم يُحفظ توقيع في الإعدادات', () => {
    expect(sealDecision({ stamp: false, signature: true }, false)).toEqual({ stamp: false, signature: false });
  });
  it('الإلغاء يوقف الطباعة', () => {
    expect(sealDecision('cancel', true)).toBeNull();
  });
});
