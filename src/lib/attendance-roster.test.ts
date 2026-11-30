import { describe, expect, it } from 'vitest';
import { isAttendanceIncluded } from './attendance-roster';
import { draftFromLine } from './hadouri';

const guard = { id: '174ade90-bdd5-4fb2-9558-c0e3ee950f96', full_name: 'حسن عادل الدوسري', role: 'حارس المدرسة', national_id: '1234567890', staff: true };
describe('permanent attendance exclusions', () => {
  it('excludes Hassan Al-Dosari while retaining other staff and teachers', () => {
    expect(isAttendanceIncluded(guard)).toBe(false);
    expect(isAttendanceIncluded({ id: 'other-staff', staff: true })).toBe(true);
    expect(isAttendanceIncluded({ id: guard.id, staff: false })).toBe(true);
  });
  it('excludes his imported Hadouri line without matching another person', () => {
    const people = [guard, { ...guard, id: 'other', full_name: 'حسين أحمد', national_id: '0987654321' }].filter(isAttendanceIncluded);
    const row = draftFromLine('حسن عادل الدوسري 1234567890 غياب', 1, 0, people);
    expect(row.excluded).toBe(true);
    expect(row.personKey).toBe('');
    expect(guard.full_name).toBe('حسن عادل الدوسري');
  });
});