import { describe, expect, it } from 'vitest';
import { attendanceRate, attendanceRateDetails, filterRatePeople, type RateAbsence } from './attendance-rate';
import type { SchoolCalendar } from './school-weeks';
const cal: SchoolCalendar = { first_week_start: '2026-11-01', total_weeks: 4, holidays: [] };
const row = (absence_date: string, leave_uploaded = false, excused = false): RateAbsence => ({ teacher_id: 'a', absence_date, leave_uploaded, excused });
const calc = (rows: RateAbsence[], calendar = cal, asOf = '2026-11-07') => attendanceRate(calendar, '2026-11-01', '2026-11-07', asOf, rows);
describe('نسبة الغياب', () => {
  it('المؤشر يحتسب الإجازات المرفوعة بعذر ولا يطرحها من أيام العمل', () => { const result = attendanceRate(cal, '2026-11-01', '2026-11-07', '2026-11-07', [row('2026-11-01', true, false), row('2026-11-02')], true); expect(result.eligible).toBe(5); expect(result.excused).toBe(1); expect(result.absent).toBe(2); expect(result.rate).toBe(40); expect(result.unexcusedRate).toBe(20); });
  it('سبعة أيام إجازة بعذر ويوم دون عذر تعطي ثمانية أيام غياب إجمالي', () => { const dates = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-08', '2026-11-09']; const result = attendanceRate(cal, '2026-11-01', '2026-11-12', '2026-11-12', [...dates.map(d => row(d, true, true)), row('2026-11-10')], true); expect(result.excused).toBe(7); expect(result.unexcused).toBe(1); expect(result.absent).toBe(8); expect(result.eligible).toBe(10); expect(result.rate).toBe(80); expect(result.unexcusedRate).toBe(10); });
  it('يظل استبعاد إجازات التقويم والجمعة والسبت ساريا في المؤشر الجديد', () => { const result = attendanceRate({ ...cal, holidays: [{ start: '2026-11-02', end: '2026-11-02', label: 'إجازة' }] }, '2026-11-01', '2026-11-07', '2026-11-07', [row('2026-11-02', true, true), row('2026-11-06', true, true), row('2026-11-07')], true); expect(result.eligible).toBe(4); expect(result.absent).toBe(0); });
  it('يعزل تقرير الشخص المحدد دون إدراج الآخرين', () => { expect(filterRatePeople([{ id: 'a', full_name: 'أحمد', specialization: '' }, { id: 'b', full_name: 'خالد', specialization: '' }], 'b', '', 'all').map(p => p.id)).toEqual(['b']); });
  it('يرتب الأسماء أبجديًا بدل نسبة الغياب', () => { expect(filterRatePeople([{ id: 'b', full_name: 'خالد', specialization: '' }, { id: 'a', full_name: 'أحمد', specialization: '' }], 'all', '', 'all').map(p => p.id)).toEqual(['a', 'b']); });
  it('يعرض اليوم مرة واحدة في تفاصيل سجل مزدوج', () => { expect(attendanceRateDetails(cal, '2026-11-01', '2026-11-07', '2026-11-07', [row('2026-11-02'), { ...row('2026-11-02'), teacher_id: 'staff-a' }]).map(d => d.date)).toEqual(['2026-11-02']); });
  it('يستبعد الجمعة والسبت من المقام والغياب', () => { const result = calc([row('2026-11-06'), row('2026-11-07'), row('2026-11-02')]); expect(result.eligible).toBe(5); expect(result.absent).toBe(1); expect(result.rate).toBe(20); });
  it('يستبعد الإجازات المدرسية المحددة بالأيام', () => { const result = calc([row('2026-11-02')], { ...cal, holidays: [{ start: '2026-11-02', end: '2026-11-03', label: 'إجازة' }] }); expect(result.eligible).toBe(3); expect(result.absent).toBe(0); });
  it('يستبعد إجازة الأسبوع الكامل', () => { const result = calc([row('2026-11-02')], { ...cal, holidays: [{ start: '2026-11-01', label: 'إجازة' }] }); expect(result.eligible).toBe(0); expect(result.rate).toBeNull(); });
  it('يستبعد إجازة الموظف المرفوعة من البسط والمقام', () => { const result = calc([row('2026-11-01', true, true), row('2026-11-02')]); expect(result.leave).toBe(1); expect(result.eligible).toBe(4); expect(result.absent).toBe(1); expect(result.rate).toBe(25); });
  it('لا يعتبر مجرد وجود عذر إجازة مرفوعة', () => { const result = calc([row('2026-11-02', false, true)]); expect(result.excused).toBe(1); expect(result.absent).toBe(1); expect(result.rate).toBe(20); });
  it('لا يكرر اليوم عند اجتماع سجل المعلم والإداري', () => { const result = calc([row('2026-11-02'), { ...row('2026-11-02'), teacher_id: 'staff-a' }]); expect(result.absent).toBe(1); expect(result.rate).toBe(20); });
  it('لا يحتسب أيام المستقبل', () => { const result = calc([row('2026-11-05')], cal, '2026-11-03'); expect(result.eligible).toBe(3); expect(result.absent).toBe(0); });
  it('لا يقسم على صفر في النطاق المعكوس', () => { expect(attendanceRate(cal, '2026-11-04', '2026-11-01', '2026-11-07', []).rate).toBeNull(); });
  it('يبقي النسبة صفرًا عند عدم وجود غياب في أيام عمل', () => { expect(calc([]).rate).toBe(0); });
  it('تحسب نسبة الغياب دون عذر منفصلة عن النسبة الإجمالية', () => { const result = calc([row('2026-11-02', false, true), row('2026-11-03'), row('2026-11-04')]); expect(result.absent).toBe(3); expect(result.unexcused).toBe(2); expect(result.rate).toBe(60); expect(result.unexcusedRate).toBe(40); });
  it('تكون نسبة الغياب دون عذر صفرًا عندما يكون الغياب كله بعذر', () => { const result = calc([row('2026-11-02', false, true)]); expect(result.rate).toBe(20); expect(result.unexcusedRate).toBe(0); });
  it('لا تحسب الإجازة المرفوعة في نسبة الغياب دون عذر', () => { const result = calc([row('2026-11-01', true, false), row('2026-11-02')]); expect(result.unexcusedRate).toBe(25); });
});
it('الدورة حضور ضمن أيام العمل حتى مع إجازة مرفوعة', () => {
  const training = { ...row('2026-11-02', true, true), excuse_note: 'دورة تدريبية' };
  for (const uploaded of [false, true]) {
    const result = attendanceRate(cal, '2026-11-01', '2026-11-07', '2026-11-07', [training], uploaded);
    expect(result.eligible).toBe(5);
    expect(result.absent).toBe(0);
    expect(result.leave).toBe(0);
    expect(result.rate).toBe(0);
  }
  expect(attendanceRateDetails(cal, '2026-11-01', '2026-11-07', '2026-11-07', [training])[0]).toMatchObject({ status: 'حاضر — دورة تدريبية', note: 'دورة تدريبية' });
});
