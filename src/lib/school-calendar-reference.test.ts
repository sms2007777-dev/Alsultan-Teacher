import { describe, expect, it } from 'vitest';
import { REFERENCE_CALENDAR as cal } from './school-calendar-reference';
import { buildWeeks, semesterOf } from './school-weeks';
import { attendanceRate, schoolRateRange } from './attendance-rate';
describe('التقويم المرفق 1448', () => {
  it('يبدأ 23 أغسطس والفصل الثاني 17 يناير', () => { expect(cal.first_week_start).toBe('2026-08-23'); expect(cal.second_semester_start).toBe('2027-01-17'); });
  it('يعرض 19 أسبوعًا لكل فصل دون ترقيم أسابيع الإجازة', () => { const weeks = buildWeeks(cal).filter(w => w.number !== null); expect(weeks.filter(w => semesterOf(cal, w.start) === 1)).toHaveLength(19); expect(weeks.filter(w => semesterOf(cal, w.start) === 2)).toHaveLength(19); });
  it('ينتهي الأسبوع الأخير 24 يونيو 2027', () => { expect(schoolRateRange(cal).to).toBe('2027-06-24'); });
  it('يعكس إجازة الخريف والعودة الاثنين 30 نوفمبر', () => { expect(attendanceRate(cal, '2026-11-20', '2026-11-29', '2027-06-24', []).eligible).toBe(0); expect(attendanceRate(cal, '2026-11-30', '2026-11-30', '2027-06-24', []).eligible).toBe(1); });
  it('يستبعد اليوم الوطني يومين كما يظهر في الملف', () => { expect(attendanceRate(cal, '2026-09-20', '2026-09-24', '2027-06-24', []).eligible).toBe(3); });
});