import { describe, expect, it } from 'vitest';
import { addResultsStudent, resultsGradeRegister } from './results-grade-entry';
import type { WState } from '@/components/results-wizard';
const w: WState = { info: { region:'', office:'', school:'', subject:'رياضيات', grade:'خامس', testType:'', term:'الأول', year:'1448هـ', teacher:'', principal:'' }, set: { mode:'compare', max:100, pass:50, near:10, count:2, t1:'قبلي', t2:'بعدي' }, classes:[{name:'خامس ١', st:[{n:'سعود',a:0,b:null}]},{name:'خامس ٢',st:[{n:'أحمد',a:75,b:90}]}], notes:'', recs:'' };
describe('grade entry register', () => {
  it('adds a new name and score without altering existing grades', () => { const previous=w.classes[0]!.st; const next=addResultsStudent(previous,'  طالب جديد ',88,null,100); expect(next).toEqual([...previous,{n:'طالب جديد',a:88,b:null}]); expect(previous).toHaveLength(1); });
  it('rejects duplicates within the class', () => expect(() => addResultsStudent(w.classes[0]!.st,'سعود',88,null,100)).toThrow('موجود'));
  it('rejects invalid grades and permits zero and unrecorded scores', () => { for (const n of [-1,101,NaN]) expect(() => addResultsStudent([],'جديد',n,null,100)).toThrow(); expect(addResultsStudent([],'جديد',0,null,100)[0]?.a).toBe(0); });
  it('prints selected class and both scores, without treating missing as zero', () => { const r=resultsGradeRegister(w,0); expect(r.rows).toHaveLength(1); expect(r.rows[0]?.values).toEqual({'قبلي (من 100)':'0','بعدي (من 100)':'لم تُرصد'}); });
  it('prints all classes without omitting students', () => expect(resultsGradeRegister(w,null).rows.map(s=>s.student_name)).toEqual(['سعود','أحمد']));
});