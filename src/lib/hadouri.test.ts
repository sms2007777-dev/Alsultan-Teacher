import { describe, expect, it } from 'vitest';
import { dailyHadouriRows, correctedDeparture, parseDeparture, draftFromLine, mergeHadouriPeople, morningMinutes, parseArrival, personKey, rowProblem, shiftForDate, validHadouriDate, type HadouriState } from './hadouri';
import { automaticAbsenceRecords, absenceRecordStatus } from './attendance-links';
import { matchesFollowup } from './absence-followup';
import { pendingLatenessStage } from './lateness-followup';
import { latenessEntitlement } from './lateness-deduction';
const teacher = { id: 't', full_name: 'أحمد علي محمد', staff: false, role: 'معلم', national_id: '1234567890' };
const shift = { active_season: 'winter', summer_start: '06:45', winter_start: '07:00', summer_from: '2026-08-01', winter_from: '2026-11-08' };
const state: HadouriState = { teacher_absences: [], staff_absences: [], teacher_lateness: [], staff_lateness: [], entries: [], shift };
describe('Hadouri reviewed daily import', () => {
  it('excludes absent people not registered in the platform from import', () => {
    const rows = ['عبدالغني الزهراني', 'هاشم الشهري', 'علي آل عوض'].map((name, index) => draftFromLine(`${name} غياب`, 1, index, [teacher]));
    expect(rows.map(row => row.excluded)).toEqual([true, true, true]);
    expect(rows.filter(row => !row.excluded)).toHaveLength(0);
    expect(rows.map(row => row.personKey)).toEqual(['', '', '']);
    expect(draftFromLine('أحمد علي محمد غياب', 1, 3, [teacher]).excluded).toBe(false);
  });
  it('projects accepted absence excuses from source without changing the imported absence', () => {
    const imported = { person_id: 't', is_staff: false, status: 'absent', arrival_time: null, minutes: 0 };
    const accepted = { teacher_id: 't', excused: true, excuse_note: 'إجازة مرضية', leave_uploaded: true };
    expect(dailyHadouriRows([teacher], { ...state, entries: [imported], teacher_absences: [accepted] })[0]?.excused).toBe(true);
    const absence = { ...accepted, id: 'a', absence_date: '2026-11-23', accountability_done: false, tbl: 'teacher_absences' as const };
    expect(matchesFollowup(absence, 'accountability', new Set())).toBe(false);
    expect(matchesFollowup(absence, 'uploaded', new Set())).toBe(true);
    const issued = automaticAbsenceRecords([{ ...absence, excused: false, leave_uploaded: false }], [], [{ id: 't', name: teacher.full_name, nid: teacher.national_id, position: 'معلم', specialty: '', staff: false }])[0];
    if (!issued) throw new Error('missing accountability');
    expect(absenceRecordStatus(issued, [absence])).toBe('بعذر — إجازة مرضية');
    expect(automaticAbsenceRecords([absence], [issued], [])).toHaveLength(0);
    expect(imported.status).toBe('absent');
  });
  it('shows only the excuse classification in daily notes', () => {
    const late = { teacher_id: 't', minutes: 10, event_time: '07:10', excused: true, note: 'كشف حضوري: تقرير الحضور اليومي.pdf' };
    expect(dailyHadouriRows([teacher], { ...state, teacher_lateness: [late] })[0]?.note).toBe('تأخر بعذر');
    const absence = { teacher_id: 't', excused: false, excuse_note: 'كشف حضوري: تقرير.pdf', leave_uploaded: false };
    expect(dailyHadouriRows([teacher], { ...state, teacher_absences: [absence] })[0]?.note).toBe('غياب بدون عذر');
  });
  it('keeps training exempt under the existing absence rules', () => {
    const training = { teacher_id: 't', excused: true, excuse_note: 'دورة تدريبية', leave_uploaded: false };
    expect(dailyHadouriRows([teacher], { ...state, teacher_absences: [training] })[0]?.status).toBe('حاضر');
    expect(dailyHadouriRows([teacher], { ...state, teacher_absences: [training] })[0]?.note).toBe('دورة تدريبية');
    expect(dailyHadouriRows([teacher], { ...state, teacher_absences: [training] })[0]?.excused).toBe(true);
    expect(automaticAbsenceRecords([{ ...training, absence_date: '2026-11-23' }], [], [])).toHaveLength(0);
  });
  it('accepts lateness excuses without rewriting arrival or minutes and removes eligibility', () => {
    const entry = { person_id: 't', is_staff: false, status: 'present', arrival_time: '14:00', minutes: 420 };
    const late = { teacher_id: 't', minutes: 420, event_time: '14:00', excused: true };
    const daily = dailyHadouriRows([teacher], { ...state, entries: [entry], teacher_lateness: [late] })[0];
    if (!daily) throw new Error('missing daily projection');
    expect(daily.excused).toBe(true);
    expect(daily.minutes).toBe(420);
    expect(daily.excusedMinutes).toBe(420);
    expect(daily.netMinutes).toBe(0);
    expect(pendingLatenessStage(daily.netMinutes, 120)).toBe(0);
    expect(latenessEntitlement(daily.netMinutes, 1).dueDays).toBe(0);
    expect(entry.arrival_time).toBe('14:00');
  });
  it('includes imported unexcused minutes in the saved lateness stages and 420-minute deduction rule', () => {
    const daily = dailyHadouriRows([teacher], { ...state, teacher_lateness: [{ teacher_id: 't', minutes: 420, event_time: '14:00', excused: false }] })[0];
    if (!daily) throw new Error('missing daily projection');
    expect(daily.netMinutes).toBe(420);
    expect(pendingLatenessStage(daily.netMinutes, 360)).toBe(420);
    expect(latenessEntitlement(daily.netMinutes, 0).dueDays).toBe(1);
    expect(latenessEntitlement(daily.netMinutes, 1).dueDays).toBe(0);
  });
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
describe('Hadouri departure dates', () => {
  it('shows missing departure explicitly without treating it as absence', () => {
    const entry = { person_id: 't', is_staff: false, status: 'present', arrival_time: '07:00', minutes: 0 };
    const row = dailyHadouriRows([teacher], { ...state, entries: [entry] }, '2026-12-08')[0];
    expect(row?.departure).toBe('لم يتم تسجيل الانصراف');
    expect(row?.status).toBe('حاضر');
  });
  it('keeps next-day departure on the attendance day', () => {
    const entry = { person_id: 't', is_staff: false, status: 'present', arrival_time: '07:00', departure_time: '00:15', departure_date: '2026-12-09', minutes: 0 };
    expect(dailyHadouriRows([teacher], { ...state, entries: [entry] }, '2026-12-08')[0]?.departure).toBe('00:15 — اليوم التالي 2026-12-09');
  });
  it('does not guess next day from an earlier clock', () => {
    const row = { ...draftFromLine('أحمد علي محمد 07:00', 1, 0, [teacher]), ...parseDeparture('00:15', '2026-12-08') };
    expect(rowProblem(row, teacher, state, '2026-12-08')).toContain('الانصراف قبل الحضور');
    expect(rowProblem({ ...row, departureDate: '2026-12-09' }, teacher, state, '2026-12-08')).toBe('');
  });
  it('reads explicit Arabic next-day and dated departure without changing arrival', () => {
    expect(parseDeparture('٠٠:١٥ اليوم التالي', '2026-12-31')).toMatchObject({ departure: '00:15', departureDate: '2027-01-01' });
    expect(parseDeparture('09/12/2026 12:15 AM', '2026-12-08')).toMatchObject({ departure: '00:15', departureDate: '2026-12-09' });
  });
  it('blocks invalid dates and ambiguous stamps', () => {
    const row = draftFromLine('أحمد علي محمد 07:00', 1, 0, [teacher]);
    for (const value of ['2026-12-07 12:50', '2026-12-10 12:50', '2026-02-30 12:50', '12:50 13:00']) {
      expect(rowProblem({ ...row, ...parseDeparture(value, '2026-12-08') }, teacher, state, '2026-12-08')).not.toBe('');
    }
  });
  it('allows enriching an older import but blocks overwriting a saved departure', () => {
    const row = { ...draftFromLine('أحمد علي محمد 07:00', 1, 0, [teacher]), ...parseDeparture('12:50', '2026-12-08') };
    const entry = { person_id: 't', is_staff: false, status: 'present', arrival_time: '07:00', minutes: 0 };
    expect(rowProblem(row, teacher, { ...state, entries: [entry] }, '2026-12-08')).toBe('');
    expect(rowProblem(row, teacher, { ...state, entries: [{ ...entry, departure_time: '13:00', departure_date: '2026-12-08' }] }, '2026-12-08')).toContain('تعارض مع انصراف محفوظ');
  });
});

describe('تصحيح الانصراف المحفوظ', () => {
  const entry = { person_id: 't', is_staff: false, status: 'present', arrival_time: '07:00', departure_time: '07:05', departure_date: '2026-12-31', minutes: 5 };
  it('ينقل الانصراف إلى اليوم التالي دون تغيير الوقت والحضور والتأخر', () => {
    const changed = { ...entry, ...correctedDeparture(entry, '2026-12-31', 'next') };
    expect(changed).toEqual({ ...entry, departure_date: '2027-01-01' });
    expect(dailyHadouriRows([teacher], { ...state, entries: [changed] }, '2026-12-31')[0]?.departure).toBe('07:05 — اليوم التالي 2027-01-01');
  });
  it('يمسح وقت الانصراف وتاريخه فقط عند اختيار لا يوجد انصراف', () => {
    const changed = { ...entry, ...correctedDeparture(entry, '2026-12-31', 'missing') };
    expect(changed).toEqual({ ...entry, departure_time: null, departure_date: null });
    expect(dailyHadouriRows([teacher], { ...state, entries: [changed] }, '2026-12-31')[0]?.status).toBe('حاضر');
    expect(dailyHadouriRows([teacher], { ...state, entries: [changed] }, '2026-12-31')[0]?.departure).toBe('لم يتم تسجيل الانصراف');
  });
  it('يرفض التحويل إلى اليوم التالي دون وقت محفوظ', () => {
    expect(() => correctedDeparture({ ...entry, departure_time: null }, '2026-12-31', 'next')).toThrow('لا يوجد وقت انصراف');
  });
});
