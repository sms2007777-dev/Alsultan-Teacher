import { describe, expect, it } from 'vitest';
import { attendanceNoteFor, combinedAttendanceNote } from './attendance-notes';
import { dailyHadouriRows, type HadouriState } from './hadouri';

describe('attendance notes', () => {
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