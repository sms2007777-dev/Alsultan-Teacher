import { describe, expect, it } from 'vitest';
import { studentRegisterRows, studentRegisterPages } from './student-register';
import type { DirectoryStudent } from './student-directory';
const row = (id: string, grade: string): DirectoryStudent => ({ id, grade, student_name: id, phone: '', full_name: '', source_key: null, updated_at: '' });
describe('student register scope and pagination', () => {
  const rows = [row('1', 'الخامس / أ'), row('2', 'خامس ٢'), row('3', 'سادس ١')];
  it('prints only the selected class', () => expect(studentRegisterRows(rows, 'خامس', 'خامس ١').map(s => s.id)).toEqual(['1']));
  it('all combines the selected grade without other grades', () => expect(studentRegisterRows(rows, 'خامس', 'all').map(s => s.id)).toEqual(['1', '2']));
  it('prints all grades when no grade is selected', () => expect(studentRegisterRows(rows, '', 'all')).toHaveLength(3));
  it('keeps 40 students or fewer on one page', () => {
    for (const count of [1, 20, 39, 40]) expect(studentRegisterPages(Array.from({ length: count }, (_, i) => i))).toHaveLength(1);
  });
  it('preserves every student when paginating larger registers', () => {
    const rows = Array.from({ length: 81 }, (_, i) => i);
    const pages = studentRegisterPages(rows);
    expect(pages.map(p => p.length)).toEqual([40, 40, 1]);
    expect(pages.flat()).toEqual(rows);
  });
});