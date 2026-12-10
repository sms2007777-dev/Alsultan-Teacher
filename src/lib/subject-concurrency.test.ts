import { describe, expect, it } from 'vitest';
import { generateTimetable, testTimetable, type BuilderCard, type BuilderRules, type BuilderSlot } from './timetable-builder';
import { evaluatePlacement } from './timetable-editor';
import { buildTimetableAudit } from './timetable-audit';
import { subjectConcurrencyRules } from './subject-concurrency';
const cards: BuilderCard[] = Array.from({length:9},(_,i)=>({id:`c${i}`,teacher:`t${i}`,section:`s${i}`,subject:'pe',weekly:1}));
const rules: BuilderRules = {days:[0,1], periods:[1,2,3,4,5,6,7], maxDaily:7,maxConsecutive:7,spreadSubjects:false,subjectConcurrency:subjectConcurrencyRules([{id:'pe',name:'البدنية',concurrent_capacity:2,shared_daily_limit:2,shared_day_limits:{'1':1}}])};
const slot = (i:number,period:number,day=0):BuilderSlot=>({card_id:`c${i}`,day,period});
const sharedTwo = [slot(0,1),slot(1,1),slot(2,2),slot(3,2)];
const issues = (s:BuilderSlot[], r=rules)=>testTimetable(cards,s,r,new Set()).filter(c=>['subject_capacity','subject_shared'].includes(c.kind));
describe('حدود البدنية المشتركة',()=>{
 it('يسمح بفصلين ويمنع الثالث في الحصة نفسها دون اشتراط قاعة',()=>{
  expect(issues([slot(0,1),slot(1,1)])).toEqual([]);
  expect(issues([slot(0,1),slot(1,1),slot(2,1)]).map(i=>i.kind)).toEqual(['subject_capacity']);
 });
 it('يسمح بحصتين مشتركتين ولا يحتسب حصة الفصل الواحد',()=>{
  expect(issues([...sharedTwo,slot(4,3),slot(5,4),slot(6,5)])).toEqual([]);
 });
 it('يمنع ثالث حصة مشتركة ويعدها مرة واحدة لا بعدد فصولها',()=>{
  expect(issues([...sharedTwo,slot(4,3),slot(5,3)]).map(i=>i.kind)).toEqual(['subject_shared']);
 });
 it('يطبق الحد الخاص بكل يوم مستقلا',()=>{
  expect(issues(sharedTwo.map(s=>({...s,day:1}))).map(i=>i.kind)).toEqual(['subject_shared']);
  expect(issues([...sharedTwo,slot(4,1,1),slot(5,1,1)])).toEqual([]);
 });
 it('صفر يمنع الاشتراك دون منع حصة منفردة',()=>{
  const r={...rules,subjectConcurrency:subjectConcurrencyRules([{id:'pe',name:'البدنية',shared_daily_limit:0}])};
  expect(issues([slot(0,1)],r)).toEqual([]);
  expect(issues([slot(0,1),slot(1,1)],r).map(i=>i.kind)).toEqual(['subject_shared']);
 });
 it('لا يعد مجموعتين من الفصل نفسه فصلين مختلفين',()=>{
  const cs=cards.map(c=>c.id==='c1'?{...c,section:'s0',group:'g2'}:c.id==='c0'?{...c,group:'g1'}:c);
  const r={...rules,subjectConcurrency:subjectConcurrencyRules([{id:'pe',name:'البدنية',concurrent_capacity:1,shared_daily_limit:0}])};
  expect(testTimetable(cs,[slot(0,1),slot(1,1)],r,new Set()).filter(i=>['subject_capacity','subject_shared'].includes(i.kind))).toEqual([]);
 });
 it('يمنع النقل اليدوي الذي ينشئ ثالث اشتراك ويجعل الاختبار غير جاهز',()=>{
  const before=[...sharedTwo,slot(4,3),slot(5,4)];
  expect(evaluatePlacement(cards,before,rules,new Set(),[],'c5',5,0,3).status).toBe('blocked');
  const audit=buildTimetableAudit({cards:cards.slice(0,6),slots:[...sharedTwo,slot(4,3),slot(5,3)],rules,unavailable:new Set()});
  expect(audit.ready).toBe(false);expect(audit.critical.some(i=>i.kind==='subject_shared')).toBe(true);
 });
 it('يحترم التوليد الحدود ويترك المقفل كما هو',()=>{
  const generated=generateTimetable(cards,rules,new Set(),[slot(0,1)],20);
  expect(generated.unplaced).toEqual([]);expect(generated.slots).toHaveLength(9);
  expect(generated.slots).toContainEqual({...slot(0,1),locked:true});
  expect(issues(generated.slots)).toEqual([]);
 });
 it('لا يفرض حدودًا على مواد غير مهيأة',()=>{
  expect(issues([slot(0,1),slot(1,1),slot(2,1)],{...rules,subjectConcurrency:{}})).toEqual([]);
 });
});
