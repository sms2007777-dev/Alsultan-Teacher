import { z } from 'zod';
import type { SavedLesson } from '@/lib/textbook-lessons';

export const TEST_KINDS = [
  { value: 'diagnostic', label: 'تشخيصي', hint: 'بداية الفصل أو الوحدة', occasions: [{ value: 'term_start', label: 'بداية الفصل' }, { value: 'unit_start', label: 'بداية الوحدة' }] },
  { value: 'judgment', label: 'حكم على النواتج', hint: 'نهاية الوحدة أو الفترة', occasions: [{ value: 'unit_end', label: 'نهاية الوحدة' }, { value: 'period_end', label: 'نهاية الفترة' }] },
  { value: 'remeasure', label: 'إعادة قياس بعد العلاج', hint: 'بعد تنفيذ العلاج', occasions: [] },
] as const;
export type TestKind = (typeof TEST_KINDS)[number]['value'];
export const kindOf = (kind: string) => TEST_KINDS.find((k) => k.value === kind);
export const kindLabel = (kind: string, occasion = '') => {
  const k = kindOf(kind);
  const o = k?.occasions.find((x) => x.value === occasion);
  return k ? `${k.label}${o ? ` — ${o.label}` : ''}` : kind;
};

/** العام الدراسي المعتمد؛ يُسأل المستخدم قبل تغييره عند بداية عام جديد. */
export const ACADEMIC_YEAR = 1448;
export const yearLabel = (year: number) => `${year.toLocaleString('ar-SA', { useGrouping: false })}هـ`;
export const QUESTION_TYPES = [
  { value: 'choice', label: 'اختيار من متعدد' }, { value: 'truefalse', label: 'صح وخطأ' }, { value: 'complete', label: 'إكمال' }, { value: 'short', label: 'إجابة قصيرة' },
  { value: 'essay', label: 'مقالي' }, { value: 'match', label: 'مزاوجة' }, { value: 'order', label: 'ترتيب' },
] as const;
export const qtypeLabel = (value: string) => QUESTION_TYPES.find((t) => t.value === value)?.label ?? 'غير محدد';

/** مفتاح ربط السؤال بالناتج: الناتج في صف الاختبار (c) أو كما دُرس في الصف السابق (p). */
export const linkKey = (outcomeId: string, prior: boolean) => `${outcomeId}:${prior ? 'p' : 'c'}`;
export const readLinkKey = (key: string) => ({ id: key.slice(0, -2), prior: key.endsWith(':p') });

export type CatalogOutcome = { id: string; number: string; text: string; grades: { grade: number; depth: string }[] };
export type VisibleOutcome = { key: string; id: string; prior: boolean; number: string; text: string; grade: number; depth: string | null; lessons: string[] };
export type TestQuestion = { uid: string; text: string; marks: string; outcomes: string[]; qtype: string; bankId: string | null };
export type TestDraft = { id: string | null; version: number; year: number; title: string; kind: string; occasion: string; listId: string; grade: number; sections: string[]; lessonIds: string[]; includePrior: boolean; questions: TestQuestion[] };

/** النواتج الظاهرة للاختبار: المرتبطة بدروسه المختارة بمستوى عمقها في صفه، ومعها في التشخيصي الناتج نفسه في الصف السابق إن دُرس فيه. */
export function visibleOutcomes(input: { grade: number; kind: string; includePrior: boolean; lessonIds: string[]; lessons: SavedLesson[]; links: { lesson_id: string; outcome_id: string }[]; outcomes: CatalogOutcome[] }): VisibleOutcome[] {
  const picked = new Set(input.lessonIds);
  const titles = new Map(input.lessons.filter((l) => l.grade === input.grade).map((l) => [l.id, l.title]));
  const byOutcome = new Map<string, string[]>();
  for (const l of input.links) {
    const title = titles.get(l.lesson_id);
    if (!picked.has(l.lesson_id) || title === undefined) continue;
    byOutcome.set(l.outcome_id, [...(byOutcome.get(l.outcome_id) ?? []), title]);
  }
  const prior = (input.kind === 'diagnostic' || input.kind === 'remeasure') && input.includePrior && input.grade > 1;
  return input.outcomes.flatMap((o) => {
    const lessons = byOutcome.get(o.id);
    if (!lessons) return [];
    const depth = (g: number) => o.grades.find((x) => x.grade === g)?.depth ?? null;
    const base = { id: o.id, number: o.number, text: o.text, lessons };
    const before = depth(input.grade - 1);
    return [
      { ...base, key: linkKey(o.id, false), prior: false, grade: input.grade, depth: depth(input.grade) },
      ...(prior && before ? [{ ...base, key: linkKey(o.id, true), prior: true, grade: input.grade - 1, depth: before }] : []),
    ];
  });
}

const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٫/g, '.');
/** الدرجة بأجزاء المئة حتى تبقى القسمة دقيقة؛ null للقيمة غير الصحيحة. */
export function marksCents(marks: string): number | null {
  const s = latin(marks.trim());
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return cents > 0 ? cents : null;
}
export const marksText = (marks: string) => { const c = marksCents(marks); return c === null ? '' : String(c / 100); };
export const formatMarks = (cents: number) => (cents / 100).toLocaleString('ar-SA', { maximumFractionDigits: 2 });

/** توزيع درجة كل سؤال على نواتجه بالتساوي دون تكرار: مجموع أنصبة النواتج يساوي مجموع درجات الأسئلة المربوطة تمامًا. */
export function outcomeShares(questions: Pick<TestQuestion, 'marks' | 'outcomes'>[]): Map<string, number> {
  const shares = new Map<string, number>();
  for (const q of questions) {
    const cents = marksCents(q.marks);
    const keys = [...new Set(q.outcomes)];
    if (cents === null || !keys.length) continue;
    const base = Math.floor(cents / keys.length);
    const extra = cents - base * keys.length;
    keys.forEach((k, i) => shares.set(k, (shares.get(k) ?? 0) + base + (i < extra ? 1 : 0)));
  }
  return shares;
}
export const totalCents = (questions: Pick<TestQuestion, 'marks'>[]) => questions.reduce((s, q) => s + (marksCents(q.marks) ?? 0), 0);

/** يُبقي روابط الأسئلة بالنواتج الظاهرة فقط؛ يُستدعى عند تغيير الدروس أو النوع أو الصف. */
export function pruneQuestions(questions: TestQuestion[], visible: VisibleOutcome[]): TestQuestion[] {
  const keys = new Set(visible.map((v) => v.key));
  return questions.map((q) => (q.outcomes.every((k) => keys.has(k)) ? q : { ...q, outcomes: q.outcomes.filter((k) => keys.has(k)) }));
}

/** ما يمنع الحفظ، وعند الاعتماد ما يمنعه أيضًا: لا يُعتمد اختبار فيه سؤال غير مربوط بناتج. */
export function testProblems(d: TestDraft, visible: VisibleOutcome[], approve: boolean): string[] {
  const p: string[] = [];
  const n = (i: number) => (i + 1).toLocaleString('ar-SA');
  if (!Number.isInteger(d.year) || d.year < 1440 || d.year > 1499) p.push('العام الدراسي غير صحيح');
  if (!d.title.trim()) p.push('اكتب عنوان الاختبار');
  if (!kindOf(d.kind)) p.push('اختر نوع الاختبار');
  if (!d.listId) p.push('اختر المادة');
  if (!d.sections.length) p.push('اختر الفصول المستهدفة');
  const keys = new Set(visible.map((v) => v.key));
  d.questions.forEach((q, i) => {
    if (!q.text.trim()) p.push(`اكتب نص السؤال ${n(i)}`);
    if (marksCents(q.marks) === null) p.push(`حدد درجة صحيحة للسؤال ${n(i)}`);
    if (q.outcomes.some((k) => !keys.has(k))) p.push(`السؤال ${n(i)} مربوط بناتج غير ظاهر`);
    if (approve && !q.outcomes.length) p.push(`السؤال ${n(i)} غير مربوط بناتج`);
  });
  if (approve && !d.lessonIds.length) p.push('اختر الدروس التي يغطيها الاختبار');
  if (approve && !d.questions.length) p.push('أضف سؤالًا واحدًا على الأقل');
  return p;
}

export const draftPayload = (d: TestDraft) => ({
  list_id: d.listId, grade: d.grade, academic_year: d.year, kind: d.kind, occasion: kindOf(d.kind)?.occasions.some((o) => o.value === d.occasion) ? d.occasion : '',
  title: d.title.trim(), sections: d.sections, lessons: d.lessonIds, include_previous: (d.kind === 'diagnostic' || d.kind === 'remeasure') && d.includePrior,
  questions: d.questions.map((q) => ({ text: q.text.trim(), marks: marksText(q.marks), qtype: qtypeLabel(q.qtype) === 'غير محدد' ? '' : q.qtype, bank_id: q.bankId ?? '', outcomes: [...new Set(q.outcomes)].map(readLinkKey) })),
});

export const testContext = z.object({
  manage_all: z.boolean(), user_id: z.string().nullable(),
  classes: z.array(z.object({ grade: z.number(), sections: z.array(z.string()) })),
  scopes: z.array(z.object({ list_id: z.string(), grade: z.number(), sections: z.array(z.string()) })),
});
export type TestContext = z.infer<typeof testContext>;
export const testDetail = z.object({
  test: z.object({ id: z.string(), title: z.string(), kind: z.string(), occasion: z.string(), list_id: z.string(), subject: z.string().nullable(), grade: z.number(), sections: z.array(z.string()), include_previous: z.boolean(), academic_year: z.number(), status: z.string(), version: z.number(), can_edit: z.boolean() }),
  teachers: z.array(z.string()),
  lessons: z.array(z.object({ id: z.string(), unit: z.string(), title: z.string(), sort: z.number(), active: z.boolean() })),
  questions: z.array(z.object({ id: z.string(), text: z.string(), marks: z.number(), qtype: z.string(), bank_id: z.string().nullable(), outcomes: z.array(z.object({ id: z.string(), prior: z.boolean() })) })),
  outcomes: z.array(z.object({ id: z.string(), number: z.string(), text: z.string(), depth: z.string().nullable(), prior_depth: z.string().nullable() })),
});
export type TestDetail = z.infer<typeof testDetail>;

/** المواد والصفوف والفصول المتاحة للمنشئ: الكل للمدير والوكيل ولجنة التحصيل، وإسناد المعلم لغيرهم. */
export function scopeOptions(ctx: TestContext, lists: { id: string }[]) {
  const scopes = ctx.manage_all ? lists.flatMap((l) => ctx.classes.map((c) => ({ list_id: l.id, grade: c.grade, sections: c.sections }))) : ctx.scopes.filter((s) => lists.some((l) => l.id === s.list_id));
  return {
    listIds: [...new Set(scopes.map((s) => s.list_id))],
    grades: (listId: string) => [...new Set(scopes.filter((s) => s.list_id === listId).map((s) => s.grade))].sort((a, b) => a - b),
    sections: (listId: string, grade: number) => scopes.find((s) => s.list_id === listId && s.grade === grade)?.sections ?? [],
  };
}

/** الربط المباشر: إذا كانت دروس الاختبار مرتبطة بناتج واحد فقط فكل سؤال غير مربوط يُربط به. */
export function autoLink(questions: TestQuestion[], visible: VisibleOutcome[]): TestQuestion[] {
  const own = visible.filter((v) => !v.prior);
  const only = own.length === 1 ? own[0] : undefined;
  if (!only) return questions;
  return questions.map((q) => (q.outcomes.length ? q : { ...q, outcomes: [only.key] }));
}

export type Confidence = 'high' | 'low';
export type Suggestion = { key: string; confidence: Confidence };
export const confidenceLabel = (c: Confidence) => (c === 'high' ? 'ثقة عالية' : 'ثقة منخفضة');
export const extractedQuestions = z.object({ rows: z.array(z.object({ text: z.string(), marks: z.string() })) });
export const suggestedOutcomes = z.object({ items: z.array(z.object({ question: z.number(), outcome: z.string(), confidence: z.enum(['high', 'low']) })) });

/** المرشحون للاقتراح هم النواتج الظاهرة للاختبار فقط، برموز قصيرة لا يقبل الرد غيرها. */
export const suggestionRefs = (visible: VisibleOutcome[]) => visible.map((v, i) => ({ ref: `n${i + 1}`, outcome: v }));
/** يقبل من رد الاقتراح ما يشير إلى سؤال موجود وناتج من المرشحين فقط؛ اقتراح واحد لكل سؤال. */
export function readSuggestions(items: { question: number; outcome: string; confidence: Confidence }[], visible: VisibleOutcome[], count: number): { index: number; key: string; confidence: Confidence }[] {
  const byRef = new Map(suggestionRefs(visible).map((r) => [r.ref, r.outcome.key]));
  const seen = new Set<number>();
  return items.flatMap((it) => {
    const index = it.question - 1, key = byRef.get(it.outcome);
    if (!Number.isInteger(index) || index < 0 || index >= count || !key || seen.has(index)) return [];
    seen.add(index);
    return [{ index, key, confidence: it.confidence }];
  });
}

/** «اعتماد الكل»: يربط الاقتراحات عالية الثقة فقط، وتبقى المنخفضة حتى يراجعها المعلم. */
export function acceptHigh(questions: TestQuestion[], suggestions: Record<string, Suggestion>): { questions: TestQuestion[]; suggestions: Record<string, Suggestion> } {
  const rest: Record<string, Suggestion> = {};
  const next = questions.map((q) => {
    const s = suggestions[q.uid];
    if (!s) return q;
    if (s.confidence !== 'high') { rest[q.uid] = s; return q; }
    return { ...q, outcomes: [...new Set([...q.outcomes, s.key])] };
  });
  return { questions: next, suggestions: rest };
}
