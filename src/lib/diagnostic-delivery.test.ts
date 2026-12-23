import { describe,it,expect } from 'vitest';
import { configProblems,deliveryPart,difficultyLabel,scoreSummary,type DeliveryQuestion } from './diagnostic-delivery';
const q=(id:string,type:string,marks:number):DeliveryQuestion=>({id,text:'س',type,marks,options:type==='essay'?[]:['أ','ب'],correct:type==='essay'?null:0,bank_id:'b',outcomes:[{id:'o',number:'1',text:'يصنف المواد',prior:false}]});
describe('تطبيق الاختبارات التشخيصية',()=>{
 it('الموضوعي يتطلب خيارات وإجابة صحيحة والمقالي يرصد يدويًا',()=>{
  expect(configProblems([{id:'a',type:'choice',options:['أ',''],correct:0}])).toHaveLength(1);
  expect(configProblems([{id:'a',type:'choice',options:['أ','ب'],correct:2}])).toHaveLength(1);
  expect(configProblems([{id:'a',type:'choice',options:['أ','ب'],correct:0},{id:'b',type:'essay',options:[],correct:null}])).toEqual([]);
 });
 it('ناتج كل سؤال ودرجته ينتقلان إلى OMR دون المقالية',()=>{
  expect(deliveryPart([q('a','choice',4),q('b','essay',3),q('c','truefalse',2)],'علوم')).toEqual({id:'diagnostic',subject:'علوم',question_count:2,answer_key:[{answer:0,points:4,skill:'',outcome:'1 — يصنف المواد'},{answer:0,points:2,skill:'',outcome:'1 — يصنف المواد'}]});
 });
 it('الدرجة المفقودة لا تُعتبر صفرًا وتبقى النتيجة غير مكتملة',()=>{
  expect(scoreSummary({a:0,b:null},[q('a','choice',4),q('b','essay',3)])).toEqual({total:0,maximum:7,missing:1});
  expect(scoreSummary({a:4,b:3},[q('a','choice',4),q('b','essay',3)])).toEqual({total:7,maximum:7,missing:0});
 });
 it('حدود الصعوبة والسهولة اختيارات المستخدم',()=>{
  expect([null,0,29.9,30,70,70.1,100].map(difficultyLabel)).toEqual(['لم تُقَس بعد','صعب جدًا','صعب جدًا','متوازن','متوازن','سهل جدًا','سهل جدًا']);
 });
});
