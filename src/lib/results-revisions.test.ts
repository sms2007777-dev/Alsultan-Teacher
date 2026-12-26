import { describe, expect, it } from 'vitest';
import { previousResults } from './results-revisions';
const info = { grade:'رابع ١', subject:'الرياضيات', year:'1448هـ', term:'الأول', period:'p1' };
const a = { id:'old', grade:'رابع 1', section:'رابع 1', subject:'رياضيات', exam_type:'اختبار فتري', max_score:60, students:[], wizard:{info} };
describe('previous class analysis', () => {
  it('asks for the same class, subject and academic period', () => expect(previousResults([a],info).map(x=>x.id)).toEqual(['old']));
  it('does not replace another class, subject, year, term or period', () => {
    for (const change of [{grade:'رابع ٢'},{subject:'العلوم'},{year:'1447هـ'},{term:'الثاني'},{period:'p2'}]) expect(previousResults([a],{...info,...change})).toEqual([]);
  });
  it('does not treat all classes as one previous class', () => expect(previousResults([a],{...info,grade:'رابع الكل'})).toEqual([]));
});