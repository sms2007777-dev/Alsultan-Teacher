import { expect, it } from 'vitest';
import { missedDutyMinutes } from './missed-duty';
it('requires minutes for each missed duty case without assuming zero or a fixed duration',()=>{
  expect(missedDutyMinutes('')).toBeNull(); expect(missedDutyMinutes(0)).toBeNull();
  expect(missedDutyMinutes('٣٥')).toBe(35); expect(missedDutyMinutes(40)).toBe(40);
  expect(missedDutyMinutes(1.5)).toBeNull(); expect(missedDutyMinutes(1441)).toBeNull();
});