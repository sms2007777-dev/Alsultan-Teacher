import { describe,it,expect } from 'vitest';
import {effectiveCycle,committeeStats,actionState,sessionState,meetingsConflict,proposedMeetingDates,type CommitteeCycle,type CommitteeAction,type CommitteeSession} from './committee-management';
const now=new Date('2026-11-21T11:00:00Z');
const cycle:CommitteeCycle={id:'c',name:'لجنة',committee_code:'code',academic_year:1448,starts_on:'2026-11-01',ends_on:'2027-06-01',required_meetings:4,cadence:'monthly',active:true,duties:'',goals:[],created_at:'',updated_at:''};
const meeting=(patch:Partial<CommitteeSession>={}):CommitteeSession=>({id:'m',cycle_id:'c',meeting_no:1,title:'اجتماع',starts_at:'2026-11-20T09:00:00Z',duration_minutes:60,status:'scheduled',agenda:'',minutes:'',decisions:'',attendees:[],files:[],legacy_id:null,created_at:'',updated_at:'',...patch});
const action=(patch:Partial<CommitteeAction>={}):CommitteeAction=>({id:'a',cycle_id:'c',session_id:'m',title:'توصية',owner_id:'u',owner_name:'مسؤول',person_key:'user:u',due_date:'2026-11-20',status:'not_started',report:'',link:'',files:[],completed_at:null,created_at:'',updated_at:'',...patch});
describe('committee management rules',()=>{
 it('keeps an inactive committee without meeting obligations or intervention while preserving its records',()=>{const c={...cycle,active:false};const m=meeting(),a=action();const effective=effectiveCycle(c,{from:'2026-08-23',to:'2027-06-24'});expect(effective.required_meetings).toBe(0);expect(proposedMeetingDates(effective)).toEqual([]);const s=committeeStats(c,[m],[a],now);expect([s.planned,s.done,s.remaining,s.late,s.actionTotal,s.actionLate,s.needsIntervention]).toEqual([0,0,0,0,0,0,false]);expect(m.status).toBe('scheduled');expect(c.required_meetings).toBe(4);});
 it('separates planned completed remaining and overdue meetings',()=>{const s=committeeStats(cycle,[meeting({status:'done'}),meeting({id:'m2'}),meeting({id:'m3',status:'cancelled'})],[],now);expect([s.planned,s.done,s.remaining,s.late,s.meetingRate]).toEqual([4,1,3,1,25]);});
 it('overdue actions follow deadline not a stored late state',()=>{expect(actionState(action(),'2026-11-21')).toBe('late');expect(actionState(action({status:'done'}),'2026-11-21')).toBe('done');expect(actionState(action({due_date:'2026-11-21'}),'2026-11-21')).toBe('not_started');});
 it('cancelled and completed meetings never turn overdue',()=>{expect(sessionState(meeting(),now)).toBe('late');expect(sessionState(meeting({status:'cancelled'}),now)).toBe('cancelled');expect(sessionState(meeting({status:'done'}),now)).toBe('done');});
 it('effectiveness includes recommendations and goals not only meeting count',()=>{const s=committeeStats({...cycle,required_meetings:1,goals:[{id:'g',title:'هدف',indicator:'عدد',target:10,achieved:5}]},[meeting({status:'done'})],[action()],now);expect(s.effectiveness).toBe(50);expect(s.goalRate).toBe(50);expect(s.needsIntervention).toBe(true);});
 it('detects overlapping monthly calendar intervals and excludes cancellations',()=>{expect(meetingsConflict(meeting(),meeting({id:'b',starts_at:'2026-11-20T09:30:00Z'}))).toBe(true);expect(meetingsConflict(meeting(),meeting({id:'b',starts_at:'2026-11-20T10:00:00Z'}))).toBe(false);expect(meetingsConflict(meeting(),meeting({id:'b',status:'cancelled'}))).toBe(false);});
 it('generates weekly or monthly proposals only within approved dates',()=>{expect(proposedMeetingDates({...cycle,cadence:'weekly',ends_on:'2026-11-15'}).map(x=>x.slice(0,10))).toEqual(['2026-11-01','2026-11-08','2026-11-15']);expect(proposedMeetingDates(cycle).map(x=>x.slice(0,10))).toEqual(['2026-11-01','2026-12-01','2027-01-01','2027-02-01']);expect(proposedMeetingDates({...cycle,cadence:'plan'})).toEqual([]);});
 it('keeps annual cycles and cancelled meetings out of completion totals',()=>expect(committeeStats(cycle,[meeting({cycle_id:'different',status:'done'})],[action({cycle_id:'different',status:'done'})],now).done).toBe(0));
 it('flags unscheduled remaining meetings only after the plan ends',()=>expect(committeeStats({...cycle,ends_on:'2026-11-20'},[],[],now).late).toBe(4));
 it('does not present an unconfigured committee as completed',()=>{const s=committeeStats({...cycle,required_meetings:0},[],[],now);expect(s.configured).toBe(false);expect(s.effectiveness).toBeNull();});
 it('a committee without dates takes the school year and a monthly count; manual values stay',()=>{
  const year={from:'2026-08-23',to:'2027-06-10'},blank={...cycle,starts_on:null,ends_on:null,required_meetings:0};
  const e=effectiveCycle(blank,year);expect([e.starts_on,e.ends_on,e.required_meetings]).toEqual(['2026-08-23','2027-06-10',10]);
  expect(proposedMeetingDates(e)).toHaveLength(10);
  expect(effectiveCycle(cycle,year)).toEqual(cycle);
  expect(effectiveCycle({...blank,cadence:'plan'},year).required_meetings).toBe(0);
  expect(effectiveCycle({...blank,required_meetings:3},year).required_meetings).toBe(3);
  const s=committeeStats(e,[meeting({status:'done',starts_at:'2026-10-18T09:00:00Z'})],[],now);expect([s.planned,s.done,s.remaining,s.late]).toEqual([10,1,9,0]);
 });
 it('distributes semester meetings across both semesters',()=>{
  const c={...cycle,cadence:'semester',starts_on:'2026-08-23',ends_on:'2027-06-24',required_meetings:4};
  const dates=proposedMeetingDates(c,'2027-01-17').map(x=>x.slice(0,10));
  expect(dates).toHaveLength(4);
  expect(dates.filter(d=>d<'2027-01-17')).toHaveLength(2);
  expect(dates.filter(d=>d>='2027-01-17')).toHaveLength(2);
  expect(effectiveCycle({...c,starts_on:null,ends_on:null,required_meetings:0},{from:'2026-08-23',to:'2027-06-24'}).required_meetings).toBe(2);
 });
});