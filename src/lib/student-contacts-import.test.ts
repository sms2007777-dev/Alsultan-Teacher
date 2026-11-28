import { describe, it, expect } from 'vitest';
import { parseStudentGrid, gradeLabel } from './student-contacts-import';
const H = ['رقم الطالب','اسم الطالب','رقم الصف','رقم الفصل','رقم الجوال'];
describe('parseStudentGrid', () => {
  it('maps grade and section codes and keeps each class separate', () => {
    const p = parseStudentGrid([H, ['1','أحمد','430','2','0548481912']]);
    expect(gradeLabel(p.valid[0]!)).toBe('الرابع / ب');
  });
  it('skips students without a phone instead of saving them', () => {
    const p = parseStudentGrid([H, ['1','أحمد','130','', '']]);
    expect(p.valid).toHaveLength(0); expect(p.problems[0]?.reason).toContain('الجوال');
  });
  it('keeps siblings sharing one phone as separate students', () => {
    const p = parseStudentGrid([H, ['1','أ','130','1','0548481912'],['2','ب','230','1','966548481912']]);
    expect(p.valid).toHaveLength(2);
  });
});
