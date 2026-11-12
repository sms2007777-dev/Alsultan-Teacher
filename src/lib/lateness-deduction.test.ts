import { describe, expect, it } from 'vitest';
import { latenessEntitlement } from './lateness-deduction';
describe('حسم التأخر التراكمي',()=>{
  it('لا يستحق عند ٤١٩ دقيقة',()=>expect(latenessEntitlement(419,0).dueDays).toBe(0));
  it('٤٢٠ دقيقة تستحق يومًا',()=>expect(latenessEntitlement(420,0).dueDays).toBe(1));
  it('٨٤٠ دقيقة دون حسم منفذ تستحق يومين',()=>expect(latenessEntitlement(840,0).dueDays).toBe(2));
  it('٨٤٠ دقيقة مع يوم منفذ تستحق يومًا إضافيًا',()=>expect(latenessEntitlement(840,1).dueDays).toBe(1));
  it('١٢٦٠ دقيقة مع يومين منفذين تستحق يومًا إضافيًا',()=>expect(latenessEntitlement(1260,2).dueDays).toBe(1));
  it('يحفظ باقي الدقائق للزيادة التالية',()=>expect(latenessEntitlement(900,1)).toEqual({earnedDays:2,dueDays:1,remainingMinutes:60}));
});