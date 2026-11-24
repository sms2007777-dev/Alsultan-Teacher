import { describe, expect, it } from 'vitest';
import { dailyMetrics, metricChange } from './dashboard-metrics';
describe('المؤشرات الأربعة المعتمدة', () => {
  const actual = dailyMetrics({ absences: [{}, {}], lateness: [{}], substitutions: [{}, {}, {}], circulars: [{ total: 5, signed: 2 }] });
  it('الغياب من سجل اليوم', () => { expect(actual.abs).toBe(2); });
  it('التأخر من سجل اليوم', () => { expect(actual.late).toBe(1); });
  it('الانتظار من حصص اليوم', () => { expect(actual.sub).toBe(3); });
  it('التعاميم من التوقيعات الناقصة', () => { expect(actual.circ).toBe(3); });
  it('لا يصنع نسبة تغير من أساس صفر', () => { expect(metricChange(4, 0)).toBe(null); });
});