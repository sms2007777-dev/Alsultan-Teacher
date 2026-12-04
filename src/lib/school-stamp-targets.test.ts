import { describe, expect, it } from 'vitest';
import { leafStampTargets } from './school-stamp-targets';

type Target = { id: string; contains: (other: Target) => boolean };
describe('ختم المطبوعات', () => {
  it('يختم كل شهادة مستقلة دون إضافة ختم آخر على غلاف المجموعة', () => {
    const first: Target = { id: 'شهادة ١', contains: () => false };
    const second: Target = { id: 'شهادة ٢', contains: () => false };
    const wrapper: Target = { id: 'المجموعة', contains: other => other === first || other === second };
    expect(leafStampTargets([wrapper, first, second])).toEqual([first, second]);
  });
  it('يبقي التقرير المنفرد هدفًا للختم ولا يضيف هدفًا عندما لا يوجد مستند', () => {
    const report: Target = { id: 'تقرير', contains: () => false };
    expect(leafStampTargets([report])).toEqual([report]);
    expect(leafStampTargets<Target>([])).toEqual([]);
  });
});