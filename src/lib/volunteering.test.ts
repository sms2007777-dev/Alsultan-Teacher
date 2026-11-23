import { describe, expect, it } from 'vitest';
import { validVolunteerDates, validVolunteerHours, volunteerSummary, type VolunteerEntry } from './volunteering';
const teachers = [{ id: 'a', full_name: 'أحمد' }, { id: 'b', full_name: 'خالد' }];
const row = (hours: number, year = '1448هـ'): VolunteerEntry => ({ id: String(hours), teacher_id: 'a', academic_year: year, hours, activity_name: '', organization: '', activity_date: null, notes: '' });
describe('ساعات العمل التطوعي', () => {
  it('يحفظ فترة من إلى مرتبة ويقبل السجلات السابقة بلا نهاية', () => {
    expect(validVolunteerDates('2026-11-23', '2026-11-25')).toBe(true);
    expect(validVolunteerDates('2026-11-23', '2026-11-23')).toBe(true);
    expect(validVolunteerDates('2026-11-25', '2026-11-23')).toBe(false);
    expect(validVolunteerDates('', '2026-11-23')).toBe(false);
    expect(validVolunteerDates('2026-11-23', '')).toBe(true);
  });
  it('يجمع ساعات الأنشطة الفعلية بدقة', () => expect(volunteerSummary(teachers, [row(2.5), row(3.25)], '1448هـ')[0]?.hours).toBe(5.75));
  it('لا يخلط الأعوام', () => expect(volunteerSummary(teachers, [row(2), row(10, '1447هـ')], '1448هـ')[0]?.hours).toBe(2));
  it('يظهر جميع المعلمين دون اختلاق ساعات لغير المرصودين', () => expect(volunteerSummary(teachers, [row(2)], '1448هـ').map(x => [x.id, x.hours])).toEqual([['a', 2], ['b', 0]]));
  it('يحفظ استقلال كل معلم', () => expect(volunteerSummary(teachers, [{ ...row(4), teacher_id: 'b' }], '1448هـ').find(x => x.id === 'a')?.hours).toBe(0));
  it('يرفض الساعات السالبة والصفر وغير الرقمية', () => { expect(validVolunteerHours(-1)).toBe(false); expect(validVolunteerHours(0)).toBe(false); expect(validVolunteerHours(NaN)).toBe(false); });
  it('يقبل كسور الساعات حتى منزلتين', () => { expect(validVolunteerHours(1.25)).toBe(true); expect(validVolunteerHours(1.234)).toBe(false); });
});