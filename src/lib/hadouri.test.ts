import { describe, expect, it } from 'vitest';
import { dailyHadouriRows, draftFromLine, mergeHadouriPeople, morningMinutes, parseArrival, personKey, rowProblem, shiftForDate, validHadouriDate, type HadouriState } from './hadouri';
const teacher = { id: 't', full_name: 'أحمد علي محمد', staff: false, role: 'معلم', national_id: '1234567890' };
const shift = { active_season: 'winter', summer_start: '06:45', winter_start: '07:00', summer_from: '2026-08-01', winter_from: '2026-11-08' };
const state: HadouriState = { teacher_absences: [], staff_absences: [], teacher_lateness: [], staff_lateness: [], entries: [], shift };
describe('Hadouri reviewed daily import', () => {
  it('merges dual identities only by national id and checks both attendance sources', () => {
    const people = mergeHadouriPeople([teacher, { ...teacher, id: 's', staff: true, role: 'وكيل' }]);
    expect(people).toHaveLength(1);
    const prior = { ...state, staff_absences: [{ teacher_id: 's', excused: false, excuse_note: '', leave_uploaded: false }] };
    const row = draftFromLine('أحمد علي محمد 07:20', 1, 0, people);
    expect(row.personKey).toBe('teacher:t');
    expect(rowProblem(row, people[0], prior, '2026-11-23')).toContain('تعارض');
    expect(dailyHadouriRows(people, prior)[0]?.status).toBe('غياب');
  });
  it('calculates morning lateness from saved season start for report date', () => {
    expect(morningMinutes('07:20', shiftForDate(shift, '2026-11-23').start)).toBe(20);
    expect(morningMinutes('07:20', shiftForDate(shift, '2026-09-01').start)).toBe(35);
    expect(morningMinutes('06:50', '07:00')).toBe(0);
  });
  it('normalizes Arabic arrival clocks without guessing ambiguous clocks', () => {
    expect(parseArrival('٠٧:٢٥ ص')).toBe('07:25');
    expect(parseArrival('12:10 AM')).toBe('00:10');
    expect(parseArrival('25:15')).toBeNull();
    expect(draftFromLine('أحمد علي محمد 07:20 12:50', 1, 0, [teacher]).arrival).toBe('');
  });
  it('only matches unique whole names or national ids, not approximate names', () => {
    expect(draftFromLine('احمد علي محمد 07:20', 1, 0, [teacher]).personKey).toBe(personKey(teacher));
    expect(draftFromLine('أحمد علي 07:20', 1, 0, [teacher]).personKey).toBe('');
    expect(draftFromLine('أحمد علي محمد 07:20', 1, 0, [teacher, { ...teacher, id: 's', staff: true }]).personKey).toBe('');
  });
  it('does not infer absence from an empty clock or missing person', () => {
    expect(draftFromLine('أحمد علي محمد', 1, 0, [teacher]).status).toBe('');
    expect(draftFromLine('أحمد علي محمد غائب', 1, 0, [teacher]).status).toBe('absent');
    expect(dailyHadouriRows([teacher], state)[0]?.status).toBe('لم يُرصد وقت الحضور');
  });
  it('blocks conflict against previous absence and preserves leave flags', () => {
    const prior = { ...state, teacher_absences: [{ teacher_id: 't', excused: true, excuse_note: 'مرضية', leave_uploaded: true }] };
    expect(rowProblem(draftFromLine('أحمد علي محمد 07:20', 1, 0, [teacher]), teacher, prior, '2026-11-23')).toContain('تعارض');
    expect(prior.teacher_absences[0]?.leave_uploaded).toBe(true);
  });
  it('blocks differing saved minutes but permits identical imports', () => {
    const prior = { ...state, teacher_lateness: [{ teacher_id: 't', minutes: 20, event_time: '07:20', excused: false }] };
    expect(rowProblem(draftFromLine('أحمد علي محمد 07:20', 1, 0, [teacher]), teacher, prior, '2026-11-23')).toBe('');
    expect(rowProblem(draftFromLine('أحمد علي محمد 07:30', 1, 0, [teacher]), teacher, prior, '2026-11-23')).toContain('تعارض');
  });
  it('accepts old or current daily reports and rejects invalid/future dates', () => {
    expect(validHadouriDate('2025-01-05', '2026-11-23')).toBe(true);
    expect(validHadouriDate('2026-11-23', '2026-11-23')).toBe(true);
    expect(validHadouriDate('2026-11-24', '2026-11-23')).toBe(false);
    expect(validHadouriDate('2026-02-30', '2026-11-23')).toBe(false);
  });
});