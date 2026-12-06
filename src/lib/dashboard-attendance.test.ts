import { describe, expect, it } from 'vitest';
import { dashboardAttendance } from './dashboard-attendance';
import { mergeHadouriPeople, type HadouriPerson, type HadouriState } from './hadouri';
const person = (id: string, staff: boolean, national_id = id): HadouriPerson => ({ id, staff, national_id, full_name: id, role: staff ? 'إداري' : 'معلم' });
const empty: HadouriState = { teacher_absences: [], staff_absences: [], teacher_lateness: [], staff_lateness: [], entries: [], shift: null };
describe('رسم حضور جميع المنسوبين', () => {
  it('يشمل المعلم والإداري من السجلات الحقيقية', () => {
    const result = dashboardAttendance([person('t', false), person('s', true)], { ...empty, entries: [{ person_id: 's', is_staff: true, status: 'present', arrival_time: '07:00', minutes: 0 }], teacher_absences: [{ teacher_id: 't', excused: true, excuse_note: '', leave_uploaded: false }] });
    expect(result).toEqual({ present: 1, absent: 1, training: 0, pending: 0, total: 2 });
  });
  it('لا يفترض حضور الاسم غير المرصود', () => { expect(dashboardAttendance([person('t', false)], empty)).toEqual({ present: 0, absent: 0, training: 0, pending: 1, total: 1 }); });
  it('لا يكرر أصحاب السجلين عند توحيد الهوية', () => { expect(dashboardAttendance(mergeHadouriPeople([person('t', false, '100'), person('s', true, '100')]), empty).total).toBe(1); });
});
it('الدورة ضمن الحضور مع الاحتفاظ بعدد التدريب كمعلومة', () => {
  expect(dashboardAttendance([person('t', false)], { ...empty, teacher_absences: [{ teacher_id: 't', excused: true, excuse_note: 'دورة تدريبية', leave_uploaded: true }] })).toEqual({ present: 1, absent: 0, training: 1, pending: 0, total: 1 });
});
