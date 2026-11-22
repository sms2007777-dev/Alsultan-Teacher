import { describe, expect, it } from 'vitest';
import { allocateSemesterDuty, dutyEligibility, DUTY_LOW_LOAD_LIMIT, secondSemesterDays, type DutyPerson, type DutySchedule, type SemesterDuty } from './duty-allocation';
const person = (id: string): DutyPerson => ({ id, full_name: id, staff: false, role: 'معلم', teacherIds: [id] });
const busy: DutySchedule[] = Array.from({ length: 11 }, (_, i) => ({ teacher_id: 'a', day: Math.floor(i / 6), period: i % 6 + 1 }));
describe('semester duty allocation', () => {
  it('starts at the saved second semester and excludes weekends and holidays', () => {
    const days = secondSemesterDays({ first_week_start: '2027-01-10', total_weeks: 2, second_semester_start: '2027-01-17', holidays: [{ start: '2027-01-18', end: '2027-01-18', label: 'إجازة' }] });
    expect(days).toEqual(['2027-01-17', '2027-01-19', '2027-01-20', '2027-01-21']);
  });
  it('allows exactly 10 weekly lessons or no timetable on any day', () => {
    expect(DUTY_LOW_LOAD_LIMIT).toBe(10);
    expect(dutyEligibility(person('a'), busy.slice(0, 10)).anyDay).toBe(true);
    expect(dutyEligibility(person('a'), busy).anyDay).toBe(false);
    expect(dutyEligibility(person('b'), busy).anyDay).toBe(true);
  });
  it('assigns more than 10 lessons only on sixth-period days', () => {
    const result = allocateSemesterDuty(['2027-01-17', '2027-01-18'], [person('a')], busy, { 'teacher:a': 2 }, []);
    expect(result.rows.map(r => r.duty_date)).toEqual(['2027-01-17']);
    expect(result.gaps).toEqual(['2027-01-18']);
  });
  it('preserves manual assignments and subtracts them from targets', () => {
    const manual: SemesterDuty = { duty_date: '2027-01-17', person_id: 'a', person_name: 'a', is_staff: false, status: 'done', assignment_mode: 'manual' };
    const result = allocateSemesterDuty(['2027-01-17','2027-01-18','2027-01-19'], [person('a'), person('b')], [], { 'teacher:a': 1, 'teacher:b': 2 }, [manual]);
    expect(result.rows[0]).toEqual(manual);
    expect(result.actual).toEqual({ 'teacher:a': 1, 'teacher:b': 2 });
  });
  it('finds a feasible matching rather than exhausting restricted days with flexible teachers', () => {
    const result = allocateSemesterDuty(['2027-01-17','2027-01-18'], [person('b'),person('a')], busy, { 'teacher:a':1,'teacher:b':1 }, []);
    expect(result.gaps).toHaveLength(0);
    expect(result.rows.find(r=>r.person_id==='a')?.duty_date).toBe('2027-01-17');
  });
  it('never exceeds quotas or overwrites earlier semester rows', () => {
    const previous: SemesterDuty = { duty_date:'2026-12-01',person_id:'a',person_name:'a',is_staff:false,status:'absent',assignment_mode:'manual' };
    const result = allocateSemesterDuty(['2027-01-17','2027-01-18','2027-01-19'], [person('a'),person('b')], [], {'teacher:a':1,'teacher:b':1}, [previous]);
    expect(result.actual['teacher:a']).toBe(1); expect(result.actual['teacher:b']).toBe(1);
    expect(result.gaps).toHaveLength(1); expect(previous.status).toBe('absent');
  });
  it('counts one lesson per day/period even when merged classes repeat rows', () => {
    expect(dutyEligibility(person('a'), [...busy.slice(0,10), ...busy.slice(0,10)]).count).toBe(10);
  });
});