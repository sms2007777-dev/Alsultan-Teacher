import { describe, expect, it } from 'vitest';
import { departureReport, missingDepartures, type DepartureEntry } from './missing-departure';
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
  it('يصنف أيام الحضور إلى انصراف في اليوم نفسه واليوم التالي وغير مسجل', () => {
    const r = departureReport([
      { ...e('2026-12-08', 'a', 'present', '13:00'), departure_date: '2026-12-08' },
      { ...e('2026-12-09', 'a', 'present', '00:15'), departure_date: '2026-12-10' },
      e('2026-12-10', 'a', 'present', null),
      e('2026-12-10', 'b', 'present', '13:05'),
      e('2026-12-08', 'b', 'absent', null, null),
    ]);
    const a = r.find(p => p.person_id === 'a')!;
    expect([a.same, a.next, a.missing]).toEqual([1, 1, 1]);
    expect(a.days.map(d => d.state)).toEqual(['same', 'next', 'missing']);
    const b = r.find(p => p.person_id === 'b')!;
    expect([b.days.length, b.same, b.next, b.missing]).toEqual([1, 1, 0, 0]);
  });
  it('لا يحسب في تقرير الانصراف يومًا لم يُقرأ فيه الانصراف لأي أحد', () => {
    expect(departureReport([e('2026-12-03', 'a', 'present', null)])).toEqual([]);
  });
});
