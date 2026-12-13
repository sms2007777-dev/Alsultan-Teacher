import { readQuestionDecision } from "./question-decision";

export const MIRROR_COLUMNS = ["الدور الأول", "الدور الثاني", "البديل", "نماذج الإجابة", "جدول المواصفات"] as const;
export const MIRROR_STATUSES = ["لم يتم التسليم", "تم التسليم", "اختبار مركزي", "لا يوجد"] as const;
export type MirrorRow = { key: string; subject: string; grade: string; teachers: string[] };

const clean = (v: string) => v.trim().replace(/\s+/g, " ");
export const mirrorRowKey = (subject: string, grade: string) => `${clean(subject)}|${clean(grade)}`;
export const mirrorCellKey = (row: string, column: string) => `${row}#${column}`;

// Primary grades (first, second, third) print separately from upper grades.
export function isPrimaryGrade(grade: string): boolean {
  return /^(ال)?(أول|اول|ثاني|ثالث)(\s|$|[0-9٠-٩])/.test(clean(grade).replace(/^الصف\s+/, ""));
}

// Subjects come only from saved question decisions of the selected term and year.
export function mirrorRows(records: { data: Record<string, string> }[], sem: string, yr: string): MirrorRow[] {
  const map = new Map<string, MirrorRow>();
  for (const r of records) {
    if (r.data["record_type"] !== "question_decision") continue;
    const d = readQuestionDecision(r.data);
    if (d.sem !== sem || d.yr !== yr) continue;
    for (const it of d.items) {
      if (!it.subject.trim() || !it.grade.trim()) continue;
      const key = mirrorRowKey(it.subject, it.grade);
      const row = map.get(key) ?? { key, subject: clean(it.subject), grade: clean(it.grade), teachers: [] };
      if (d.teacher && !row.teachers.includes(d.teacher)) row.teachers.push(d.teacher);
      map.set(key, row);
    }
  }
  return [...map.values()].sort((a, b) => a.grade.localeCompare(b.grade, "ar") || a.subject.localeCompare(b.subject, "ar"));
}

export function mirrorStatus(statuses: Record<string, string>, row: string, column: string): string {
  const v = statuses[mirrorCellKey(row, column)];
  return v && MIRROR_STATUSES.some(s => s === v) ? v : "لم يتم التسليم";
}

export const mirrorTitle = (sem: string, yr: string) => `مرآة متابعة تسليم نماذج الأسئلة والإجابة لاختبارات الفصل الدراسي ${sem} ${yr}`;
