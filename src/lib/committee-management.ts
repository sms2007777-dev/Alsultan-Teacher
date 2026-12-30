import { addDays, addMonths } from 'date-fns';
import type { Database, Json } from '@/integrations/supabase/types';
type Rows = Database['public']['Tables'];
export type CommitteeCycle = Rows['committee_cycles']['Row'];
export type CycleMember = Rows['committee_cycle_members']['Row'];
export type CommitteeSession = Rows['committee_sessions']['Row'];
export type CommitteeAction = Rows['committee_actions']['Row'];
export type ClosingReport = Rows['committee_closing_reports']['Row'];
export type CommitteeFile = {path:string;name:string};
export type CommitteeGoal = {id:string;title:string;indicator:string;target:number;achieved:number};
export type CommitteeSnapshot = {cycle:CommitteeCycle;members:CycleMember[];meetings:CommitteeSession[];actions:CommitteeAction[];as_of:string;principal:string};
export const CADENCES = {weekly:'أسبوعية',monthly:'شهرية',semester:'فصلية',plan:'حسب الخطة'};
export const SESSION_STATES = {scheduled:'مقرر',done:'تم',late:'متأخر',cancelled:'ملغى'};
export const ACTION_STATES = {not_started:'لم يبدأ',in_progress:'جارٍ التنفيذ',done:'تم الإنجاز',late:'متأخر'};
export const MEMBER_ROLES = {chair:'رئيس اللجنة',rapporteur:'المقرر',member:'عضو'};
export const isoDay = (d:Date) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
/** إزاحة يوم تقويمي وفق توقيت الرياض، دون الاعتماد على المنطقة الزمنية للجهاز. */
export const saDayOffset = (date:Date, days:number) => { const [year=0,month=1,day=1]=isoDay(date).split('-').map(Number); const shifted=new Date(Date.UTC(year,month-1,day+days,12)); return shifted.toISOString().slice(0,10); };
export const saDate = (s:string) => new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{timeZone:'Asia/Riyadh',day:'numeric',month:'short',year:'numeric'}).format(new Date(s.length===10?s+'T12:00:00+03:00':s));
export function committeeFiles(value:Json):CommitteeFile[] {return Array.isArray(value)?value.flatMap(f=>f&&typeof f==='object'&&!Array.isArray(f)&&typeof f['path']==='string'&&typeof f['name']==='string'?[{path:f['path'],name:f['name']}]:[]):[];}
export function committeeGoals(value:Json):CommitteeGoal[] {return Array.isArray(value)?value.flatMap(g=>g&&typeof g==='object'&&!Array.isArray(g)&&typeof g['id']==='string'&&typeof g['title']==='string'?[{id:g['id'],title:g['title'],indicator:typeof g['indicator']==='string'?g['indicator']:'',target:typeof g['target']==='number'?g['target']:0,achieved:typeof g['achieved']==='number'?g['achieved']:0}]:[]):[];}
export function sessionState(m:Pick<CommitteeSession,'status'|'starts_at'|'duration_minutes'>,now:Date){return m.status==='done'?'done':m.status==='cancelled'?'cancelled':new Date(m.starts_at).getTime()+m.duration_minutes*60000<now.getTime()?'late':'scheduled';}
export function actionState(a:Pick<CommitteeAction,'status'|'due_date'>,today:string){return a.status==='done'?'done':a.due_date<today?'late':a.status==='in_progress'?'in_progress':'not_started';}
export const percent = (done:number,total:number) => total?Math.min(100,Math.round(done/total*1000)/10):0;
export function committeeStats(c:CommitteeCycle,meetings:CommitteeSession[],actions:CommitteeAction[],now:Date):{planned:number;done:number;remaining:number;late:number;meetingRate:number;actionTotal:number;actionDone:number;actionRemaining:number;actionLate:number;actionRate:number;goalRate:number|null;effectiveness:number|null;commitment:number|null;needsIntervention:boolean;configured:boolean} {
 if(!c.active)return committeeStats({...c,active:true,required_meetings:0,goals:[]},[],[],now);
 const ms=meetings.filter(m=>m.cycle_id===c.id),as=actions.filter(a=>a.cycle_id===c.id),done=ms.filter(m=>m.status==='done').length,planned=c.required_meetings,remaining=Math.max(0,planned-done);
 const datedLate=ms.filter(m=>sessionState(m,now)==='late').length;
 const ended=!!c.ends_on&&c.ends_on<isoDay(now);
 const late=ended?Math.max(datedLate,remaining):datedLate;
 const actionDone=as.filter(a=>a.status==='done').length,actionLate=as.filter(a=>actionState(a,isoDay(now))==='late').length;
 const goals=committeeGoals(c.goals).filter(g=>g.target>0),goalRate=goals.length?Math.round(goals.reduce((n,g)=>n+percent(g.achieved,g.target),0)/goals.length*10)/10:null;
 const meetingRate=percent(done,planned),actionRate=percent(actionDone,as.length);
 const components=[...(planned>0?[meetingRate]:[]),...(as.length?[actionRate]:[]),...(goalRate===null?[]:[goalRate])];
 const effectiveness=components.length?Math.round(components.reduce((n,r)=>n+r,0)/components.length*10)/10:null;
 const dueActions=as.filter(a=>a.due_date<isoDay(now)),onTime=dueActions.filter(a=>a.status==='done'&&a.completed_at&&isoDay(new Date(a.completed_at))<=a.due_date).length;
 const dueMeetings=ms.filter(m=>m.status!=='cancelled'&&new Date(m.starts_at).getTime()+m.duration_minutes*60000<now.getTime());
 const commitment=dueMeetings.length+dueActions.length?percent(dueMeetings.filter(m=>m.status==='done').length+onTime,dueMeetings.length+dueActions.length):null;
 return {planned,done,remaining,late,meetingRate,actionTotal:as.length,actionDone,actionRemaining:as.length-actionDone,actionLate,actionRate,goalRate,effectiveness,commitment,needsIntervention:late>0||actionLate>0,configured:planned>0&&!!c.starts_on&&!!c.ends_on};
}
export function meetingsConflict(a:Pick<CommitteeSession,'id'|'starts_at'|'duration_minutes'|'status'>,b:Pick<CommitteeSession,'id'|'starts_at'|'duration_minutes'|'status'>){if(a.id===b.id||a.status==='cancelled'||b.status==='cancelled')return false;const x=new Date(a.starts_at).getTime(),y=new Date(b.starts_at).getTime();return x<y+b.duration_minutes*60000&&y<x+a.duration_minutes*60000;}
export function proposedMeetingDates(c:Pick<CommitteeCycle,'starts_on'|'ends_on'|'required_meetings'|'cadence'>,semesterStart?:string|null):string[]{
 if(!c.starts_on||!c.ends_on||c.cadence==='plan'||c.required_meetings<=0)return [];
 const start=new Date(c.starts_on+'T09:00:00+03:00'),end=new Date(c.ends_on+'T09:00:00+03:00');
 if(c.cadence==='semester'){
  const midpoint=new Date((start.getTime()+end.getTime())/2),requested=semesterStart?new Date(semesterStart+'T09:00:00+03:00'):midpoint;
  const second=requested.getTime()>start.getTime()&&requested.getTime()<end.getTime()?requested:midpoint;
  const total=Math.min(c.required_meetings,200),firstCount=Math.ceil(total/2);
  return [{from:start,to:second,count:firstCount},{from:second,to:end,count:total-firstCount}].flatMap(({from,to,count})=>Array.from({length:count},(_,i)=>new Date(from.getTime()+(to.getTime()-from.getTime())*(count===1?0:i/count)))).filter(d=>d.getTime()>=start.getTime()&&d.getTime()<=end.getTime()).map(d=>d.toISOString());
 }
 return Array.from({length:Math.min(c.required_meetings,200)},(_,i)=>c.cadence==='weekly'?addDays(start,i*7):addMonths(start,i)).filter(d=>isoDay(d)<=String(c.ends_on)).map(d=>d.toISOString());
}
/** اللجنة كما تُعرض وتُحسب: التواريخ الفارغة من عام التقويم المدرسي، والعدد غير المحدد من الدورية؛ القيم المحفوظة يدويًا لا تتغير. */
export function effectiveCycle(c:CommitteeCycle,year:{from:string;to:string}|null):CommitteeCycle{
 if(!c.active)return {...c,required_meetings:0};
 const starts_on=c.starts_on??year?.from??null,ends_on=c.ends_on??year?.to??null;
 if(starts_on&&ends_on&&ends_on<starts_on)return c;
 const required_meetings=c.required_meetings>0?c.required_meetings:c.cadence==='semester'?2:proposedMeetingDates({starts_on,ends_on,cadence:c.cadence,required_meetings:200}).length;
 return {...c,starts_on,ends_on,required_meetings};
}
