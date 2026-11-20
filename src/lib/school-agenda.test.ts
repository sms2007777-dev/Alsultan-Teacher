import { describe,it,expect } from 'vitest';
import { agendaStats,taskState,recurringDates,weekStart } from './school-agenda';
describe('school agenda rules',()=>{
 it('starts its school week on Sunday',()=>expect(weekStart(new Date('2026-11-20T12:00:00'))).toBe('2026-11-15'));
 it('recurs once each week on its assigned day',()=>{const t={weekday:1,starts_on:'2026-11-15',ends_on:null};expect(recurringDates(t,'2026-11-15')).toEqual(['2026-11-16']);expect(recurringDates(t,'2026-11-22')).toEqual(['2026-11-23']);});
 it('does not recur before start or after stopping',()=>{expect(recurringDates({weekday:1,starts_on:'2026-11-22',ends_on:null},'2026-11-15')).toEqual([]);expect(recurringDates({weekday:1,starts_on:'2026-11-15',ends_on:'2026-11-20'},'2026-11-22')).toEqual([]);});
 it('overdue unfinished work is late but completed work stays done',()=>{expect(taskState({status:'in_progress',due_date:'2026-11-19'},'2026-11-20')).toBe('late');expect(taskState({status:'done',due_date:'2026-11-19'},'2026-11-20')).toBe('done');expect(taskState({status:'not_started',due_date:'2026-11-20'},'2026-11-20')).toBe('not_started');});
 it('calculates weekly completion from this weeks tasks only',()=>expect(agendaStats([{status:'done',due_date:'2026-11-16'},{status:'in_progress',due_date:'2026-11-18'},{status:'not_started',due_date:'2026-11-21'}],'2026-11-20')).toEqual({total:3,done:1,late:1,pending:2,rate:33}));
 it('empty weeks have zero progress',()=>expect(agendaStats([],'2026-11-20').rate).toBe(0));
});