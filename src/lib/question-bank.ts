import { linkKey, qtypeLabel, yearLabel, type TestDraft, type TestQuestion } from './diagnostic-tests';

export type BankQuestion = {
  id: string; root_id: string; version: number; list_id: string; grade: number; text: string; marks: number; qtype: string;
  owner_id: string; owner_name: string; academic_year: number; lessons: string[]; outcomes: { id: string; prior: boolean }[];
};
export type BankFilter = { lessonId?: string; outcomeId?: string; text?: string };

const norm = (s: string) => s.replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase().trim();

/** البحث في البنك حسب الدرس أو الناتج أو نص السؤال. */
export function filterBank(rows: BankQuestion[], f: BankFilter): BankQuestion[] {
  const text = norm(f.text ?? '');
  return rows.filter((r) => (!f.lessonId || r.lessons.includes(f.lessonId)) && (!f.outcomeId || r.outcomes.some((o) => o.id === f.outcomeId)) && (!text || norm(r.text).includes(text)));
}

/** السؤال المأخوذ من البنك ينتقل معه ربطه بنواتجه ونسخته في البنك. */
export const bankToQuestion = (b: BankQuestion, uid: string): TestQuestion => ({ uid, text: b.text, marks: String(b.marks), qtype: b.qtype, bankId: b.id, outcomes: b.outcomes.map((o) => linkKey(o.id, o.prior)) });

/** إضافة سؤال من البنك إلى الاختبار: تُضاف دروسه المتاحة إلى دروس الاختبار حتى تبقى نواتجه ظاهرة ومربوطة. */
export function addFromBank(d: TestDraft, b: BankQuestion, uid: string, availableLessons: ReadonlySet<string>): TestDraft {
  if (b.list_id !== d.listId || b.grade !== d.grade) return d;
  const lessonIds = [...new Set([...d.lessonIds, ...b.lessons.filter((id) => availableLessons.has(id))])];
  const includePrior = d.includePrior || (d.kind === 'diagnostic' && d.grade > 1 && b.outcomes.some((o) => o.prior));
  return { ...d, lessonIds, includePrior, questions: [...d.questions, bankToQuestion(b, uid)] };
}

/** عدد أسئلة البنك لكل ناتج، والنواتج التي ليس لها أسئلة. */
export function outcomeCoverage<T extends { id: string }>(outcomes: T[], counts: ReadonlyMap<string, number>): { rows: (T & { count: number })[]; missing: number } {
  const rows = outcomes.map((o) => ({ ...o, count: counts.get(o.id) ?? 0 }));
  return { rows, missing: rows.filter((r) => !r.count).length };
}

export type BankNames = { subject: string; gradeName: (grade: number) => string; lesson: (id: string) => string; outcome: (id: string) => string };
/** صفوف التصدير (Excel وPDF) من الأسئلة المعروضة نفسها. */
export function bankExportRows(rows: BankQuestion[], names: BankNames): Record<string, string | number>[] {
  return rows.map((r, i) => ({
    'م': i + 1, 'السؤال': r.text, 'نوع السؤال': qtypeLabel(r.qtype), 'الدرجة': r.marks, 'المادة': names.subject, 'الصف': names.gradeName(r.grade),
    'الدرس': r.lessons.map(names.lesson).filter(Boolean).join('، '),
    'الناتج': r.outcomes.map((o) => `${names.outcome(o.id)}${o.prior ? ' (الصف السابق)' : ''}`).filter(Boolean).join('، '),
    'صاحب السؤال': r.owner_name || '—', 'العام الدراسي': yearLabel(r.academic_year), 'النسخة': r.version,
  }));
}
