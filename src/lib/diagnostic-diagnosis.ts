import type { DeliveryQuestion } from './diagnostic-delivery';

export const DEFAULT_THRESHOLD = 50;
export const outcomeKey = (id: string, prior: boolean) => `${id}:${prior ? 'p' : 'c'}`;
export type Sum = { earned: number; possible: number };
export type Scores = Record<string, number | null>;
type Question = Pick<DeliveryQuestion, 'id' | 'marks' | 'outcomes' | 'text'>;

/** نسبة الإتقان = مجموع الدرجات في أسئلة الناتج ÷ المخصص له؛ null إذا لم يُرصد شيء. */
export const masteryRate = (s: Sum) => (s.possible > 0 ? Math.round((s.earned * 1000) / s.possible) / 10 : null);
/** مستويان فقط: متقن (الحد فأكثر) وخلل (أقل من الحد). */
export const isMastered = (rate: number, threshold: number) => rate >= threshold;
export const levelLabel = (rate: number | null, threshold: number) => (rate === null ? 'لم يُرصد' : isMastered(rate, threshold) ? 'متقن' : 'خلل');

/** نصيب كل ناتج من درجات الطالب: درجة السؤال تُقسم على نواتجه بالتساوي، والسؤال غير المرصود لا يدخل في البسط ولا المقام. */
export function studentOutcomes(questions: Question[], scores: Scores): Map<string, Sum> {
  const out = new Map<string, Sum>();
  for (const q of questions) {
    const score = scores[q.id];
    if (typeof score !== 'number' || !q.outcomes.length) continue;
    for (const o of q.outcomes) {
      const key = outcomeKey(o.id, o.prior), s = out.get(key) ?? { earned: 0, possible: 0 };
      out.set(key, { earned: s.earned + score / q.outcomes.length, possible: s.possible + q.marks / q.outcomes.length });
    }
  }
  return out;
}

export type GapKind = 'general' | 'partial' | 'individual';
export const GAP_KINDS: Record<GapKind, { label: string; suggestion: string }> = {
  general: { label: 'خلل عام', suggestion: 'إعادة تدريس للفصل' },
  partial: { label: 'خلل جزئي', suggestion: 'مجموعة علاجية' },
  individual: { label: 'خلل فردي', suggestion: 'خطة علاجية فردية' },
};
/** عام: أكثر من نصف من رُصدت درجاتهم لم يتقنوه؛ فردي: طالب أو طالبان؛ جزئي: ما بينهما. */
export function gapKind(weak: number, measured: number): GapKind | null {
  if (weak <= 0 || measured <= 0) return null;
  if (weak * 2 > measured) return 'general';
  return weak <= 2 ? 'individual' : 'partial';
}

export type OutcomeDiagnosis = { key: string; id: string; prior: boolean; number: string; text: string; rate: number | null; measured: number; weak: string[]; kind: GapKind | null; cumulative: boolean; suggestion: string };
export const CUMULATIVE_LABEL = 'خلل متراكم من الصف السابق';

/** تشخيص الفصل: كل ناتج ونسبته من الأضعف إلى الأقوى، مع تصنيف الخلل والخلل المتراكم. */
export function classDiagnosis(questions: Question[], students: { id: string; scores: Scores }[], threshold: number): OutcomeDiagnosis[] {
  const meta = new Map<string, { id: string; prior: boolean; number: string; text: string }>();
  for (const q of questions) for (const o of q.outcomes) meta.set(outcomeKey(o.id, o.prior), o);
  const total = new Map<string, Sum & { measured: number; weak: string[] }>();
  for (const st of students) {
    for (const [key, s] of studentOutcomes(questions, st.scores)) {
      const t = total.get(key) ?? { earned: 0, possible: 0, measured: 0, weak: [] };
      const r = masteryRate(s);
      total.set(key, { earned: t.earned + s.earned, possible: t.possible + s.possible, measured: t.measured + 1, weak: r !== null && !isMastered(r, threshold) ? [...t.weak, st.id] : t.weak });
    }
  }
  const gap = (key: string) => { const t = total.get(key); const r = t ? masteryRate(t) : null; return r !== null && !isMastered(r, threshold); };
  const rows = [...meta].map(([key, o]) => {
    const t = total.get(key) ?? { earned: 0, possible: 0, measured: 0, weak: [] };
    const kind = gapKind(t.weak.length, t.measured);
    const cumulative = gap(outcomeKey(o.id, false)) && gap(outcomeKey(o.id, true));
    const base = kind ? GAP_KINDS[kind].suggestion : '';
    return { key, ...o, rate: masteryRate(t), measured: t.measured, weak: t.weak, kind, cumulative, suggestion: cumulative ? `${base || 'علاج'} يبدأ من مستوى الصف السابق` : base };
  });
  return rows.sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101) || a.number.localeCompare(b.number, 'ar', { numeric: true }) || Number(b.prior) - Number(a.prior));
}

/** النواتج التي لم يتقنها الطالب. */
export function studentGaps(questions: Question[], scores: Scores, threshold: number) {
  const meta = new Map<string, { id: string; prior: boolean; number: string; text: string }>();
  for (const q of questions) for (const o of q.outcomes) meta.set(outcomeKey(o.id, o.prior), o);
  return [...studentOutcomes(questions, scores)].flatMap(([key, s]) => { const r = masteryRate(s), o = meta.get(key); return r !== null && o && !isMastered(r, threshold) ? [{ key, ...o, rate: r }] : []; }).sort((a, b) => a.rate - b.rate);
}

/** السؤال الذي أخطأ فيه أكثر من نصف من رُصدت درجاتهم (أقل من نصف درجته) يحتاج مراجعة صياغة. */
export function questionsToReview(questions: Question[], students: { scores: Scores }[]) {
  return questions.flatMap((q, index) => {
    const got = students.flatMap((s) => (typeof s.scores[q.id] === 'number' ? [s.scores[q.id] as number] : []));
    const wrong = got.filter((v) => v < q.marks / 2).length;
    return got.length && wrong * 2 > got.length ? [{ id: q.id, index, text: q.text, wrong, answered: got.length, outcomes: q.outcomes.map((o) => outcomeKey(o.id, o.prior)) }] : [];
  });
}

export type SummaryRow = { test_id: string; title: string; list_id: string; subject: string; grade: number; section: string; outcome_id: string; prior: boolean; number: string; outcome_text: string; earned: number; possible: number; students: number };
/** مقارنة الفصول داخل المادة والصف، من الأضعف إلى الأقوى. */
export function compareSections(rows: SummaryRow[]) {
  const m = new Map<string, Sum & { subject: string; grade: number; section: string; students: number }>();
  for (const r of rows) {
    const k = `${r.list_id}|${r.grade}|${r.section}`, t = m.get(k) ?? { subject: r.subject, grade: r.grade, section: r.section, earned: 0, possible: 0, students: 0 };
    m.set(k, { ...t, earned: t.earned + r.earned, possible: t.possible + r.possible, students: Math.max(t.students, r.students) });
  }
  return [...m.values()].map((t) => ({ ...t, rate: masteryRate(t) })).sort((a, b) => a.subject.localeCompare(b.subject, 'ar') || a.grade - b.grade || (a.rate ?? 101) - (b.rate ?? 101));
}
/** أضعف النواتج على مستوى المادة والصف (أو المدرسة كلها). */
export function weakestOutcomes(rows: SummaryRow[], threshold: number) {
  const m = new Map<string, Sum & { subject: string; grade: number; number: string; text: string; prior: boolean; sections: Set<string> }>();
  for (const r of rows) {
    const k = `${r.list_id}|${r.grade}|${outcomeKey(r.outcome_id, r.prior)}`, t = m.get(k) ?? { subject: r.subject, grade: r.grade, number: r.number, text: r.outcome_text, prior: r.prior, earned: 0, possible: 0, sections: new Set<string>() };
    t.sections.add(r.section);
    m.set(k, { ...t, earned: t.earned + r.earned, possible: t.possible + r.possible });
  }
  return [...m.values()].map((t) => ({ ...t, sections: t.sections.size, rate: masteryRate(t) })).filter((t) => t.rate !== null && !isMastered(t.rate, threshold)).sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0));
}
