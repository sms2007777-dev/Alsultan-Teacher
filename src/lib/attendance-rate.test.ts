import { describe, expect, it } from 'vitest';
import { attendanceRate, type RateAbsence } from './attendance-rate';
import type { SchoolCalendar } from './school-weeks';
const cal: SchoolCalendar = { first_week_start: '2026-11-01', total_weeks: 4, holidays: [] };
const row = (absence_date: string, leave_uploaded = false, excused = false): RateAbsence => ({ teacher_id: 'a', absence_date, leave_uploaded, excused });
const calc = (rows: RateAbsence[], calendar = cal, asOf = '2026-11-07') => attendanceRate(calendar, '2026-11-01', '2026-11-07', asOf, rows);
describe('نسبة الغياب', () => {
  it('يستبعد الجمعة والسبت من المقام والغياب', () => { const result = calc([row('2026-11-06'), row('2026-11-07'), row('2026-11-02')]); expect(result.eligible).toBe(5); expect(result.absent).toBe(1); expect(result.rate).toBe(20); });
  it('يستبعد الإجازات المدرسية المحددة بالأيام', () => { const result = calc([row('2026-11-02')], { ...cal, holidays: [{ start: '2026-11-02', end: '2026-11-03', label: 'إجازة' }] }); expect(result.eligible).toBe(3); expect(result.absent).toBe(0); });
  it('يستبعد إجازة الأسبوع الكامل', () => { const result = calc([row('2026-11-02')], { ...cal, holidays: [{ start: '2026-11-01', label: 'إجازة' }] }); expect(result.eligible).toBe(0); expect(result.rate).toBeNull(); });
  it('يستبعد إجازة الموظف المرفوعة من البسط والمقام', () => { const result = calc([row('2026-11-01', true, true), row('2026-11-02')]); expect(result.leave).toBe(1); expect(result.eligible).toBe(4); expect(result.absent).toBe(1); expect(result.rate).toBe(25); });
  it('لا يعتبر مجرد وجود عذر إجازة مرفوعة', () => { const result = calc([row('2026-11-02', false, true)]); expect(result.excused).toBe(1); expect(result.absent).toBe(1); expect(result.rate).toBe(20); });
  it('لا يكرر اليوم عند اجتماع سجل المعلم والإداري', () => { const result = calc([row('2026-11-02'), { ...row('2026-11-02'), teacher_id: 'staff-a' }]); expect(result.absent).toBe(1); expect(result.rate).toBe(20); });
  it('لا يحتسب أيام المستقبل', () => { const result = calc([row('2026-11-05')], cal, '2026-11-03'); expect(result.eligible).toBe(3); expect(result.absent).toBe(0); });
  it('لا يقسم على صفر في النطاق المعكوس', () => { expect(attendanceRate(cal, '2026-11-04', '2026-11-01', '2026-11-07', []).rate).toBeNull(); });
  it('يبقي النسبة صفرًا عند عدم وجود غياب في أيام عمل', () => { expect(calc([]).rate).toBe(0); });
});