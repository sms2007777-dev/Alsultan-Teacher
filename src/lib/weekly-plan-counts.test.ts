import { describe, expect, it } from 'vitest';
import { calendarForYear, linkedWeeklyMetric, weeklyPlanCounts } from './weekly-plan-counts';
import { buildWeeks } from './school-weeks';
const calendar = { first_week_start: '2026-08-23', total_weeks: 36, holidays: [] };
const start = '2026-09-20';
describe('weekly deputy linked counts', () => {
  it('maps the fifth week to its own Sunday through Thursday', () => {
    expect(buildWeeks(calendar).find(w => w.number === 5)?.start).toBe(start);
    expect(weeklyPlanCounts(start, calendar, [], [], []).map(d => d.date)).toEqual(['2026-09-20','2026-09-21','2026-09-22','2026-09-23','2026-09-24']);
  });
  it('includes both excuse states but excludes training and duplicate teachers', () => {
    const a = [false, true].map((excused, i) => ({ teacher_id: String(i), absence_date: start, excused, excuse_note: '' }));
    a.push({ teacher_id: 'course', absence_date: start, excused: true, excuse_note: 'دورة تدريبية' }, a[0] ?? a[1] ?? {teacher_id:'0',absence_date:start,excused:false,excuse_note:''});
    expect(weeklyPlanCounts(start, calendar, a, [], [])[0]?.absences).toBe(2);
  });
  it('counts morning-late teachers once including accepted excuses, excluding training', () => {
    const l = ['a','a','b','course'].map(teacher_id => ({teacher_id,late_date:start,kind:'morning',minutes:25}));
    l.push({teacher_id:'early',late_date:start,kind:'early_leave',minutes:10});
    expect(weeklyPlanCounts(start,calendar,[{teacher_id:'course',absence_date:start,excused:true,excuse_note:'دورة تدريبية'}],l,[])[0]?.lateTeachers).toBe(2);
  });
  it('counts unique assigned teachers and all saved waiting needs, including uncovered ones', () => {
    const subs = [1,2,3].map(period => ({absent_teacher_id:'absent',sub_date:start,period,substitute_teacher_id:period===3?null:'teacher'}));
    expect(weeklyPlanCounts(start,calendar,[],[],subs)[0]).toMatchObject({waitingTeachers:1,waitingPeriods:3});
    expect(weeklyPlanCounts('2026-09-27',calendar,[],[],subs)[0]?.waitingPeriods).toBe(0);
  });
  it('does not count holiday records and respects calendar numbering', () => {
    const c = {...calendar,holidays:[{start,end:start,label:'إجازة'}]};
    expect(weeklyPlanCounts(start,c,[{teacher_id:'a',absence_date:start,excused:false,excuse_note:''}],[],[])[0]?.absences).toBe(0);
  });
  it('keeps the materials field manual and changes only linked task ids', () => {
    expect(linkedWeeklyMetric('academic','source-9')).toBe('waitingPeriods');
    expect(linkedWeeklyMetric('academic','source-10')).toBe('waitingTeachers');
    expect(linkedWeeklyMetric('academic','source-11')).toBe('waitingSubjects');
    expect(linkedWeeklyMetric('school','source-9')).toBe('lateTeachers');
    expect(linkedWeeklyMetric('school','source-10')).toBe('absences');
    expect(linkedWeeklyMetric('students','source-10')).toBeNull();
  });
  it('separates years instead of using the same dates for two academic years', () => {
    expect(calendarForYear(calendar,1449).first_week_start).toBe('2027-08-23');
  });
});
import { weeklyPlanCounts as wpc2, linkedWeeklyMetric as lwm2 } from './weekly-plan-counts';
import { describe as d2, it as i2, expect as e2 } from 'vitest';
d2('waiting subjects', () => {
  i2('maps عدد المواد to waitingSubjects', () => { e2(lwm2('academic', 'source-11')).toBe('waitingSubjects'); });
});
