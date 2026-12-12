import { studentDirectoryGroups, type DirectoryStudent } from './student-directory';

export function studentRegisterRows(rows: DirectoryStudent[], grade = '', className = '', query = '') {
  return studentDirectoryGroups(rows).filter(g => (!grade || g.grade === grade) && (!className || className === 'all' || g.className === className))
    .flatMap(g => g.students.map(s => ({ ...s, className: g.className })))
    .filter(s => !query || s.student_name.includes(query) || s.phone.includes(query));
}
export function studentRegisterPages<T>(rows: T[]): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < rows.length; i += 40) pages.push(rows.slice(i, i + 40));
  return pages;
}