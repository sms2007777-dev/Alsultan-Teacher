import { describe, expect, it } from 'vitest';
import { deductionCandidates, deductionDates, deductionSnapshot } from './absence-deduction';
describe('absence deduction rules', () => {
  it('offers only people recorded absent on the chosen day including staff', () => {
    const people = [{ id:'t',full_name:'معلم',national_id:'1',specialty:'علوم',staff:false },{ id:'s',full_name:'إداري',national_id:'2',specialty:'إداري',staff:true },{ id:'p',full_name:'حاضر',national_id:'3',specialty:'',staff:false }];
    expect(deductionCandidates(people,[{teacher_id:'t',absence_date:'2026-11-12',staff:false,excused:false},{teacher_id:'s',absence_date:'2026-11-12',staff:true,excused:true}], '2026-11-12').map(p=>p.id)).toEqual(['t','s']);
  });
  it('keeps nonconsecutive days separate without counting intervening days', () => {
    expect(deductionDates(['2026-11-12','2026-11-08','2026-11-12'])).toEqual(['2026-11-08','2026-11-12']);
  });
  it('changing default affects new decisions only', () => {
    expect(deductionSnapshot('النص الجديد','النص المحفوظ')).toBe('النص المحفوظ');
    expect(deductionSnapshot('النص الجديد')).toBe('النص الجديد');
  });
});