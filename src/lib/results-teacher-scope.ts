import { gradeRank, shortGradeName, toArabicDigits } from "./grade-order";
import { specificSectionKey } from "./results-progress";

/** مادة وفصل يدرّسهما المعلم؛ المصدر الجدول الدراسي، وإسناد المواد والفصول لمن لا جدول له. */
export type ScopeOption = { teacher: string; subject: string; grade: string; section: string };

const SUBJECT_ALIASES: Record<string, string> = {
  "دين": "الدراسات الإسلامية", "اجتماع": "الدراسات الاجتماعية", "اجتماعيات": "الدراسات الاجتماعية",
  "رياضيات": "الرياضيات", "علوم": "العلوم", "لغتي": "اللغة العربية", "E": "اللغة الإنجليزية", "انجليزي": "اللغة الإنجليزية",
  "رقمية": "المهارات الرقمية", "أسرية": "المهارات الحياتية", "بدنية": "التربية البدنية", "فنية": "التربية الفنية",
};
export const canonicalSubject = (subject: string) => SUBJECT_ALIASES[subject.trim()] ?? subject.trim();

export function sectionNumber(section: string): number {
  return Number(specificSectionKey(section) || 0);
}

export function teacherScopeOptions(assignments: ScopeOption[], schedule: ScopeOption[]): ScopeOption[] {
  const scheduled = new Set(schedule.map((a) => a.teacher));
  const seen = new Set<string>();
  const extra: ScopeOption[] = [];
  for (const row of schedule) {
    if (!row.teacher) continue;
    const option = { ...row, subject: canonicalSubject(row.subject) };
    const key = [option.teacher, option.subject, gradeRank(option.grade), sectionNumber(option.section)].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    extra.push(option);
  }
  return [...extra, ...assignments.filter((a) => !scheduled.has(a.teacher))];
}

/**
 * يملأ المادة والفصول من إسناد المعلم: مادة واحدة تُختار مباشرة، وفصل واحد يصبح صف التحليل،
 * وعدة فصول تصبح فصول التحليل. الصف المحدد يدويًا بفصل معيّن لا يُستبدل.
 */
export function teacherClassFill(options: ScopeOption[], teachers: string[], info: { subject: string; grade: string }): { subject?: string; grade?: string; classes?: string[] } {
  const mine = options.filter((o) => teachers.includes(o.teacher) && gradeRank(o.grade) >= 1 && gradeRank(o.grade) <= 6 && !/متوسط|ثانوي/.test(o.grade));
  if (!mine.length) return {};
  const subjects = [...new Set(mine.map((o) => o.subject).filter(Boolean))];
  const subject = info.subject.trim() || (subjects.length === 1 ? subjects[0]! : "");
  const out: { subject?: string; grade?: string; classes?: string[] } = !info.subject.trim() && subject ? { subject } : {};
  const scoped = subject ? mine.filter((o) => o.subject === subject) : mine;
  const current = info.grade.trim();
  if (current && !/الكل$/.test(current)) return out;
  const ranks = [...new Set(scoped.map((o) => gradeRank(o.grade)))];
  const rank = current ? gradeRank(current) : ranks.length === 1 ? ranks[0]! : 0;
  if (rank < 1 || rank > 6) return out;
  const sections = [...new Set(scoped.filter((o) => gradeRank(o.grade) === rank).map((o) => sectionNumber(o.section)).filter((n) => n > 0))].sort((a, b) => a - b);
  if (!sections.length) return out;
  const name = shortGradeName(String(rank));
  const classes = sections.map((n) => `${name} ${toArabicDigits(n)}`);
  return { ...out, grade: classes.length === 1 ? classes[0]! : `${name} الكل`, classes };
}
