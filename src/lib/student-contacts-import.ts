import { normalizeWhatsAppPhone } from './communication';
export const GRADE_NAMES: Record<string,string> = {'130':'الأول','230':'الثاني','330':'الثالث','430':'الرابع','530':'الخامس','630':'السادس'};
export const SECTION_NAMES: Record<string,string> = {'1':'أ','2':'ب','3':'ج','4':'د','5':'هـ','6':'و','7':'ز','8':'ح'};
export type StudentContactRow = { student_id: string; student_name: string; grade: string; section: string; phone: string };
export type StudentImportPreview = { valid: StudentContactRow[]; problems: { row: number; name: string; reason: string }[] };
const clean = (v: unknown) => String(v ?? '').replace(/[\u200e\u200f\u2066-\u2069]/g, '').trim();
export function gradeLabel(r: Pick<StudentContactRow,'grade'|'section'>) { return r.section ? `${r.grade} / ${r.section}` : r.grade; }
/** grid = rows starting at the header row (row 1 in the sheet). */
export function parseStudentGrid(grid: unknown[][]): StudentImportPreview {
  const head = (grid[0] ?? []).map(clean); const col = (n: string) => head.findIndex(h => h === n);
  const idx = { id: col('رقم الطالب'), name: col('اسم الطالب'), grade: col('رقم الصف'), section: col('رقم الفصل'), phone: col('رقم الجوال') };
  if (idx.id < 0 || idx.name < 0 || idx.grade < 0 || idx.phone < 0) throw new Error('الملف لا يحتوي الأعمدة: رقم الطالب، اسم الطالب، رقم الصف، رقم الجوال.');
  const valid: StudentContactRow[] = []; const problems: StudentImportPreview['problems'] = []; const seen = new Set<string>();
  grid.slice(1).forEach((r, i) => {
    const row = i + 2; const id = clean(r[idx.id]); const name = clean(r[idx.name]).replace(/\s+/g, ' ');
    if (!id && !name) return;
    const gCode = clean(r[idx.grade]); const sCode = idx.section >= 0 ? clean(r[idx.section]) : ''; const phone = normalizeWhatsAppPhone(clean(r[idx.phone]));
    const grade = GRADE_NAMES[gCode] ?? ''; const section = sCode ? (SECTION_NAMES[sCode] ?? sCode) : '';
    const bad = !id ? 'رقم الطالب فارغ' : !name ? 'اسم الطالب فارغ' : !grade ? `رقم الصف غير معروف (${gCode || 'فارغ'})` : !phone ? 'رقم الجوال فارغ أو غير صحيح' : seen.has(id) ? 'رقم الطالب مكرر في الملف' : '';
    if (bad) { problems.push({ row, name: name || id, reason: bad }); return; }
    seen.add(id); valid.push({ student_id: id, student_name: name, grade, section, phone: phone! });
  });
  return { valid, problems };
}
