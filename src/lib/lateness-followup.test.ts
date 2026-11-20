import { describe, expect, it } from 'vitest';
import { pendingLatenessStage, reachedLatenessStage } from './lateness-followup';

describe('مراحل متابعة التأخر', () => {
  it('لا إجراء تحت ١٢٠', () => expect(reachedLatenessStage(119)).toBe(0));
  it('انخفاض الدقائق بعد قبول العذر يخفض المرحلة أو يلغي الاستحقاق دون إلغاء التنفيذ السابق', () => {
    expect(pendingLatenessStage(180, 0)).toBe(180);
    expect(pendingLatenessStage(120, 0)).toBe(120);
    expect(pendingLatenessStage(119, 0)).toBe(0);
    expect(pendingLatenessStage(120, 180)).toBe(0);
  });
  it.each([120, 180, 240, 300, 360, 420, 840])('يظهر عند بلوغ %i دقيقة', stage => {
    expect(pendingLatenessStage(stage, 0)).toBe(stage);
    expect(reachedLatenessStage(stage - 1)).not.toBe(stage);
  });
  it('يختفي بعد التنفيذ وحتى المرحلة التالية', () => {
    expect(pendingLatenessStage(120, 120)).toBe(0);
    expect(pendingLatenessStage(179, 120)).toBe(0);
    expect(pendingLatenessStage(180, 120)).toBe(180);
  });
  it('يعرض المرحلة الحالية مرة واحدة عند تجاوز عدة مراحل', () => {
    expect(pendingLatenessStage(390, 120)).toBe(360);
    expect(pendingLatenessStage(419, 360)).toBe(0);
    expect(pendingLatenessStage(420, 360)).toBe(420);
  });
  it('يبقى مخفيًا بعد ٨٤٠ المنفذة دون اختلاق مرحلة أخرى', () => expect(pendingLatenessStage(900, 840)).toBe(0));
});