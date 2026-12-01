import { describe, expect, it } from 'vitest';
import { isAttendanceIncluded, filterAttendanceRoster } from './attendance-roster';
import { draftFromLine } from './hadouri';

const guard = { id: '174ade90-bdd5-4fb2-9558-c0e3ee950f96', full_name: 'حسن عادل الدوسري', role: 'حارس المدرسة', national_id: '1234567890', staff: true };
describe('permanent attendance exclusions', () => {
  const person = { id: 'one', staff: false };
  const exclusion = { person_id: 'one', is_staff: false, scope: '2026-11-30', excluded: true, updated_at: '' };
  it('excludes a selected day only without changing another day', () => {
    expect(filterAttendanceRoster([person], [exclusion], '2026-11-30')).toHaveLength(0);
    expect(filterAttendanceRoster([person], [exclusion], '2026-12-01')).toHaveLength(1);
  });
  it('permanently excludes all daily rosters and the general attendance list', () => {
    expect(filterAttendanceRoster([person], [{ ...exclusion, scope: 'all' }], '2026-12-01')).toHaveLength(0);
    expect(filterAttendanceRoster([person], [{ ...exclusion, scope: 'all' }])).toHaveLength(0);
  });
  it('restores a person after canceling an exclusion', () => {
    expect(filterAttendanceRoster([person], [{ ...exclusion, excluded: false }], '2026-11-30')).toHaveLength(1);
  });
  it('excludes both merged identities without matching unrelated staff', () => {
    const merged = { ...person, aliases: [{ id: 'staff-one', staff: true }] };
    expect(filterAttendanceRoster([merged, { id: 'other', staff: true }], [{ ...exclusion, person_id: 'staff-one', is_staff: true }], '2026-11-30')).toEqual([{ id: 'other', staff: true }]);
  });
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