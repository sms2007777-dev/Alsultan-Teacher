export const ATTENDANCE_NOTE_PRESETS = ['مشكلة تقنية في حضوري', 'نسيان التحضير في الوقت المحدد'] as const;
export type AttendanceDailyNote = { person_id: string; is_staff: boolean; note: string };

export function attendanceNoteFor(person: { id: string; staff: boolean }, notes: AttendanceDailyNote[]) {
  return notes.find(n => n.person_id === person.id && n.is_staff === person.staff)?.note ?? '';
}

export function combinedAttendanceNote(existing: string, manual: string) {
  return [existing, manual].filter(Boolean).join('، ');
}