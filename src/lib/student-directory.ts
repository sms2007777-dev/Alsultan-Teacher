import { z } from 'zod';
import { gradeRank, shortGradeName, unifiedClassName } from './grade-order';
import { normalizeWhatsAppPhone } from './communication';
export type DirectoryStudent = { id: string; source_key: string | null; student_name: string; full_name: string; phone: string; grade: string; updated_at: string };
export const studentDirectoryInput = z.object({
  id: z.string().uuid().nullable(), expected: z.string().nullable(),
  name: z.string().trim().min(2, 'أدخل اسم الطالب كاملًا.').max(200),
  phone: z.string().trim().max(40).refine(v => !v || /^9665\d{8}$/.test(normalizeWhatsAppPhone(v) ?? ''), 'أدخل رقم جوال سعودي صحيحًا أو اتركه فارغًا.'),
  grade: z.string().trim().min(1).max(100),
});
export function studentDirectoryGroups(rows: DirectoryStudent[]) {
  const groups = new Map<string, { grade: string; className: string; students: DirectoryStudent[] }>();
  for (const row of rows) {
    const className = unifiedClassName(row.grade);
    const group = groups.get(className) ?? { grade: shortGradeName(row.grade), className, students: [] };
    group.students.push(row); groups.set(className, group);
  }
  return [...groups.values()].sort((a,b) => gradeRank(a.grade)-gradeRank(b.grade) || a.className.localeCompare(b.className,'ar',{numeric:true})).map(g=>({...g,students:g.students.sort((a,b)=>a.student_name.localeCompare(b.student_name,'ar'))}));
}
