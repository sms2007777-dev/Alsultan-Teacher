import { describe, expect, it } from 'vitest';
import { buildReminders, holidayOn } from './duty-reminders';
const people = new Map([['a', { id: 'a', name: 'أحمد', phone: '0500000000', isStaff: false }], ['b', { id: 'b', name: 'بدر', phone: null, isStaff: true }]]);
const base = { holidays: [{ start: '2026-11-20', end: '2026-11-29', label: 'إجازة الخريف' }], people, duty: [{ person_id: 'a', person_name: 'أحمد' }, { person_id: 'b', person_name: 'بدر' }], supervision: [{ day: 1, person_id: 'a', person_name: 'أحمد', location: 'المقصف' }], substitutions: [{ period: 3, substitute_teacher_id: 'b', substitute_staff_id: null, grade: 'خامس', section: '2', subject: 'علوم' }] };
describe('duty reminders', () => {
  it('sends nothing on Friday, Saturday or calendar holidays', () => {
    expect(holidayOn('2026-12-04', [])).toBe('الجمعة');
    expect(holidayOn('2026-12-05', [])).toBe('السبت');
    expect(buildReminders({ ...base, date: '2026-11-23', absentIds: new Set() })).toEqual([]);
  });
  it('skips absent people and includes duty, same-weekday supervision and substitutions', () => {
    const r = buildReminders({ ...base, date: '2026-11-30', absentIds: new Set(['b']) });
    expect(r.map(x => `${x.kind}:${x.personId}`)).toEqual(['duty:a', 'supervision:a']);
    expect(buildReminders({ ...base, date: '2026-11-30', absentIds: new Set() }).length).toBe(4);
  });
});
