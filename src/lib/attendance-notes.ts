export const ATTENDANCE_NOTE_PRESETS = ['مشكلة تقنية في حضوري', 'نسيان التحضير في الوقت المحدد'] as const;
export type AttendanceDailyNote = { person_id: string; is_staff: boolean; note: string };

export function noteAttendanceStatus(note: string, status: string, manual: 'auto' | 'keep' | 'present' | 'absent', arrival = '', previousArrival = '') {
  // The correction RPC's keep branch updates only notes/excuses, not arrival.
  if ((manual === 'auto' || manual === 'keep') && ['حاضر', 'متأخر'].includes(status) && arrival.trim() && arrival !== previousArrival) return 'present';
  if (manual !== 'auto') return manual;
  return note.trim() && !['حاضر', 'متأخر', 'دورة تدريبية'].includes(status) ? 'present' : 'keep';
}

export function attendanceNoteFor(person: { id: string; staff: boolean }, notes: AttendanceDailyNote[]) {
  return notes.find(n => n.person_id === person.id && n.is_staff === person.staff)?.note ?? '';
}

export function combinedAttendanceNote(existing: string, manual: string) {
  return [existing, manual].filter(Boolean).join('، ');
}