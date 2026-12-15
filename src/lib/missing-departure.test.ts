import { describe, expect, it } from 'vitest';
import { missingDepartures, type DepartureEntry } from './missing-departure';
const e = (d: string, id: string, status: string, dep: string | null, arrival: string | null = '06:50'): DepartureEntry => ({ attendance_date: d, person_id: id, is_staff: false, person_name: id, status, arrival_time: arrival, departure_time: dep });
describe('missingDepartures', () => {
  it('يحصر الحاضر دون انصراف مع التواريخ', () => {
    const r = missingDepartures([e('2026-12-09', 'a', 'present', null), e('2026-12-09', 'b', 'present', '13:00'), e('2026-12-10', 'a', 'present', null), e('2026-12-10', 'b', 'present', '13:05')]);
    expect(r).toHaveLength(1);
    expect(r[0]!.days.map(d => d.date)).toEqual(['2026-12-09', '2026-12-10']);
  });
  it('لا يحسب الغائب', () => {
    expect(missingDepartures([e('2026-12-09', 'a', 'absent', null, null), e('2026-12-09', 'b', 'present', '13:00')])).toEqual([]);
  });
  it('لا يحسب يومًا لم يُقرأ فيه الانصراف لأي أحد', () => {
    expect(missingDepartures([e('2026-12-03', 'a', 'present', null), e('2026-12-03', 'b', 'present', null)])).toEqual([]);
  });
  it('يكفي انصراف مسجل في أي إدخال لليوم نفسه', () => {
    expect(missingDepartures([e('2026-12-09', 'a', 'present', null), e('2026-12-09', 'a', 'present', '13:00')])).toEqual([]);
  });
});
