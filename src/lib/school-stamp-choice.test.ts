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