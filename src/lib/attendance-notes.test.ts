import { describe, expect, it } from 'vitest';
import { attendanceNoteFor, combinedAttendanceNote, noteAttendanceStatus } from './attendance-notes';
import { dailyHadouriRows, type HadouriState } from './hadouri';

describe('attendance notes', () => {
  it('converts an absent person to present when a note is added', () => {
    expect(noteAttendanceStatus('مشكلة تقنية في حضوري', 'غياب', 'auto')).toBe('present');
  });
  it('allows manually keeping absence despite a note', () => {
    expect(noteAttendanceStatus('نسيان التحضير في الوقت المحدد', 'غياب', 'absent')).toBe('absent');
    expect(noteAttendanceStatus('ملاحظة', 'غياب', 'keep')).toBe('keep');
  });
  it('never changes status for an empty automatic note', () => {
    expect(noteAttendanceStatus(' ', 'غياب', 'auto')).toBe('keep');
  });
  it('keeps existing lateness when adding a technical note', () => {
    expect(noteAttendanceStatus('مشكلة تقنية في حضوري', 'متأخر', 'auto')).toBe('keep');
  });
  it.each(['مشكلة تقنية في حضوري', 'نسيان التحضير في الوقت المحدد', 'ملاحظة يدوية', ''])('saves a changed late arrival with any note (%s)', note => {
    expect(noteAttendanceStatus(note, 'متأخر', 'auto', '07:10', '07:35')).toBe('present');
  });
  it('saves arrival changes while keeping an existing present/late classification', () => {
    expect(noteAttendanceStatus('ملاحظة', 'متأخر', 'keep', '07:10', '07:35')).toBe('present');
    expect(noteAttendanceStatus('ملاحظة', 'حاضر', 'auto', '07:10', '06:55')).toBe('present');
  });
  it('does not recalculate unchanged times or override explicit absence and training', () => {
    expect(noteAttendanceStatus('ملاحظة', 'متأخر', 'auto', '07:35', '07:35')).toBe('keep');
    expect(noteAttendanceStatus('ملاحظة', 'متأخر', 'absent', '07:10', '07:35')).toBe('absent');
    expect(noteAttendanceStatus('ملاحظة', 'دورة تدريبية', 'auto', '07:10', '07:35')).toBe('keep');
    expect(noteAttendanceStatus('ملاحظة', 'غياب', 'keep', '07:10', '')).toBe('keep');
  });
  it.each([true, false])('projects lateness excuse into notes, not the status (%s)', excused => {
    const state: HadouriState = { teacher_absences: [], staff_absences: [], teacher_lateness: [{ teacher_id: 'one', minutes: 20, event_time: '07:20', excused }], staff_lateness: [], entries: [], shift: null };
    const row = dailyHadouriRows([{ id: 'one', staff: false, full_name: 'منسوب', role: 'معلم', national_id: '' }], state)[0];
    expect(row?.status).toBe('متأخر');
    expect(row?.note).toBe(excused ? 'تأخر بعذر' : 'تأخر بدون عذر');
    expect(row?.minutes).toBe(20);
    expect(row?.netMinutes).toBe(excused ? 0 : 20);
  });
  it.each([true, false])('projects absence excuse into notes, not the status (%s)', excused => {
    const state: HadouriState = { teacher_absences: [{ teacher_id: 'one', excused, excuse_note: '', leave_uploaded: false }], staff_absences: [], teacher_lateness: [], staff_lateness: [], entries: [], shift: null };
    const row = dailyHadouriRows([{ id: 'one', staff: false, full_name: 'منسوب', role: 'معلم', national_id: '' }], state)[0];
    expect(row?.status).toBe('غياب');
    expect(row?.note).toBe(excused ? 'غياب بعذر' : 'غياب بدون عذر');
  });
  it('keeps notes scoped to the correct staff or teacher identity', () => {
    const notes = [{ person_id: 'one', is_staff: true, note: 'ملاحظة' }];
    expect(attendanceNoteFor({ id: 'one', staff: false }, notes)).toBe('');
    expect(attendanceNoteFor({ id: 'one', staff: true }, notes)).toBe('ملاحظة');
  });
  it('preserves the existing absence explanation alongside the daily note', () => {
    expect(combinedAttendanceNote('إجازة مرضية', 'ملاحظة')).toBe('إجازة مرضية، ملاحظة');
    expect(combinedAttendanceNote('إجازة مرضية', '')).toBe('إجازة مرضية');
  });
  it('does not excuse or erase attendance when a technical note is recorded', () => {
    const person = { id: 'one', staff: false, full_name: 'منسوب', role: 'معلم', national_id: '' };
    const state: HadouriState = { teacher_absences: [], staff_absences: [], teacher_lateness: [{ teacher_id: 'one', minutes: 35, event_time: '07:35', excused: false }], staff_lateness: [], entries: [], shift: null };
    const before = dailyHadouriRows([person], state)[0];
    if (!before) throw new Error('Missing daily record');
    const after = { ...before, note: combinedAttendanceNote(before.note, 'مشكلة تقنية في حضوري') };
    expect(after.status).toBe('متأخر');
    expect(after.arrival).toBe('07:35');
    expect(after.netMinutes).toBe(35);
    expect(after.excusedMinutes).toBe(0);
    expect(state.teacher_lateness[0]?.minutes).toBe(35);
  });
});