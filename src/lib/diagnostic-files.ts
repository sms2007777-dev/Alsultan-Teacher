import { z } from 'zod';
import { gapKind, isMastered, masteryRate, outcomeKey, type GapKind, type Sum, type SummaryRow } from './diagnostic-diagnosis';
import { actionComparison, type Followup, type RemedyAction } from './diagnostic-remedy';
import { kindLabel } from './diagnostic-tests';

export const fileData = z.object({
  manage: z.boolean(),
  tests: z.array(z.object({ id: z.string(), title: z.string(), kind: z.string(), occasion: z.string(), subject: z.string(), grade: z.number(), date: z.string(), maximum: z.number(), questions: z.array(z.object({ text: z.string(), marks: z.number(), outcomes: z.array(z.object({ id: z.string(), prior: z.boolean() })) })) })),
  sections: z.array(z.object({ test_id: z.string(), section: z.string(), teachers: z.array(z.string()) })),
  students: z.array(z.object({ test_id: z.string(), section: z.string(), id: z.string(), name: z.string(), earned: z.number(), possible: z.number() })),
});
export type FileData = z.infer<typeof fileData>;
/** نطاق الملف: مادة وصف، أو فصل محدد، أو المدرسة كاملة (قيم فارغة)، ولفترة من تاريخ إلى تاريخ. */
export type Scope = { subject: string; grade: number; section: string; from: string; to: string };

export const FILES = {
  achievement: { label: 'ملف التحصيل الدراسي', parts: [['cover', 'الغلاف'], ['tests', 'ملخص الاختبارات المنفذة'], ['levels', 'توزيع الطلاب على المستويين'], ['struggling', 'الطلاب المتعثرون والإجراءات'], ['compare', 'مقارنة قبل العلاج وبعده'], ['signs', 'التوقيعات']] },
  outcomes: { label: 'ملف نواتج التعلم', parts: [['cover', 'الغلاف'], ['table', 'جدول النواتج المقيسة'], ['analysis', 'تحليل النواتج التي فيها خلل'], ['plan', 'خطة المعالجة'], ['remeasure', 'نتائج إعادة القياس'], ['recs', 'التوصيات'], ['signs', 'التوقيعات']] },
} as const;
export type FileKind = keyof typeof FILES;

const round1 = (n: number) => Math.round(n * 10) / 10;
const arSort = (a: string, b: string) => a.localeCompare(b, 'ar', { numeric: true });
const inSection = (s: Scope, section: string) => !s.section || section === s.section;

/** اختبارات النطاق والفترة؛ تاريخ الاختبار هو تاريخ أول رصد له. */
export const scopedTests = (data: FileData, s: Scope) => data.tests.filter((t) => (!s.subject || t.subject === s.subject) && (!s.grade || t.grade === s.grade) && (!s.from || t.date >= s.from) && (!s.to || t.date <= s.to));
/** اختبارات الحكم على المستوى: كل اختبارات النطاق عدا إعادة القياس، فهي تظهر في مقارنة قبل العلاج وبعده. */
const baseTests = (data: FileData, s: Scope) => new Map(scopedTests(data, s).filter((t) => t.kind !== 'remeasure').map((t) => [t.id, t]));

/** ملخص الاختبارات المنفذة: النوع والتاريخ وعدد الطلاب ومتوسط الدرجات. */
export function testSummary(data: FileData, s: Scope) {
  return scopedTests(data, s).flatMap((t) => {
    const st = data.students.filter((x) => x.test_id === t.id && inSection(s, x.section));
    if (!st.length) return [];
    return [{ id: t.id, title: t.title, kind: kindLabel(t.kind, t.occasion), subject: t.subject, grade: t.grade, date: t.date, sections: [...new Set(st.map((x) => x.section))].sort(arSort), students: st.length, mean: round1(st.reduce((n, x) => n + x.earned, 0) / st.length), maximum: t.maximum }];
  });
}

export type StudentLevel = { subject: string; grade: number; section: string; id: string; name: string; rate: number; mastered: boolean };
/** مستوى الطالب في المادة = مجموع درجاته المرصودة ÷ المخصص لها في اختبارات النطاق؛ متقن عند الحد فأكثر. */
export function studentLevels(data: FileData, s: Scope, threshold: number): StudentLevel[] {
  const tests = baseTests(data, s), m = new Map<string, Sum & Omit<StudentLevel, 'rate' | 'mastered'>>();
  for (const x of data.students) {
    const t = tests.get(x.test_id);
    if (!t || !inSection(s, x.section)) continue;
    const k = `${t.subject}|${t.grade}|${x.section}|${x.id}`, c = m.get(k) ?? { subject: t.subject, grade: t.grade, section: x.section, id: x.id, name: x.name, earned: 0, possible: 0 };
    m.set(k, { ...c, earned: c.earned + x.earned, possible: c.possible + x.possible });
  }
  return [...m.values()].flatMap(({ earned, possible, ...p }) => { const rate = masteryRate({ earned, possible }); return rate === null ? [] : [{ ...p, rate, mastered: isMastered(rate, threshold) }]; })
    .sort((a, b) => arSort(a.subject, b.subject) || a.grade - b.grade || arSort(a.section, b.section) || arSort(a.name, b.name));
}
/** توزيع الطلاب على المستويين لكل مادة وصف وفصل، مع الإجمالي. */
export function levelDistribution(levels: StudentLevel[]) {
  const m = new Map<string, { subject: string; grade: number; section: string; students: number; mastered: number; gap: number }>();
  for (const l of levels) {
    const k = `${l.subject}|${l.grade}|${l.section}`, c = m.get(k) ?? { subject: l.subject, grade: l.grade, section: l.section, students: 0, mastered: 0, gap: 0 };
    m.set(k, { ...c, students: c.students + 1, mastered: c.mastered + Number(l.mastered), gap: c.gap + Number(!l.mastered) });
  }
  const rows = [...m.values()], sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((n, r) => n + f(r), 0);
  return { rows, total: { students: sum((r) => r.students), mastered: sum((r) => r.mastered), gap: sum((r) => r.gap) } };
}
export const share = (part: number, whole: number) => (whole > 0 ? round1((part * 100) / whole) : null);

/** إجراءات النطاق: ما أُنشئ على اختبارات النطاق وفصله. */
export function scopedActions(data: FileData, followup: Pick<Followup, 'actions'>, s: Scope): RemedyAction[] {
  const tests = baseTests(data, s);
  return followup.actions.filter((a) => tests.has(a.test_id) && inSection(s, a.section)).sort((a, b) => arSort(a.subject, b.subject) || a.grade - b.grade || arSort(a.section, b.section) || arSort(a.number, b.number));
}
/** المتعثرون: من مستواهم «خلل»، مع النواتج التي لم يتقنوها والإجراءات التي شملتهم. */
export function strugglingStudents(data: FileData, followup: Pick<Followup, 'gaps' | 'actions'>, s: Scope, threshold: number) {
  const tests = baseTests(data, s), actions = scopedActions(data, followup, s);
  const same = (l: StudentLevel, x: { subject: string; grade: number; section: string }) => x.subject === l.subject && x.grade === l.grade && x.section === l.section;
  return studentLevels(data, s, threshold).filter((l) => !l.mastered).map((l) => ({
    ...l,
    outcomes: [...new Set(followup.gaps.filter((g) => tests.has(g.test_id) && same(l, g) && g.students.some((x) => x.id === l.id)).map((g) => g.number))].sort(arSort),
    actions: actions.filter((a) => same(l, a) && a.students.some((x) => x.id === l.id)),
  }));
}
/** مقارنة قبل العلاج وبعده لكل طالب في كل إجراء. */
export const studentComparisons = (actions: RemedyAction[], threshold: number) => actions.flatMap((a) => actionComparison(a, threshold).rows.map((r) => ({ ...r, action: a })));

export type OutcomeRow = { key: string; id: string; prior: boolean; number: string; text: string; subject: string; grade: number; rate: number | null; mastered: boolean; measured: number; sections: { section: string; rate: number | null }[] };
/** كل النواتج المقيسة في النطاق ونسبة إتقانها، من الأضعف إلى الأقوى. */
export function outcomeTable(rows: SummaryRow[], data: FileData, s: Scope, threshold: number): OutcomeRow[] {
  const tests = baseTests(data, s), m = new Map<string, Sum & Omit<OutcomeRow, 'rate' | 'mastered' | 'sections'> & { per: Map<string, Sum> }>();
  for (const r of rows) {
    if (!tests.has(r.test_id) || !inSection(s, r.section)) continue;
    const k = `${r.list_id}|${r.grade}|${outcomeKey(r.outcome_id, r.prior)}`, c = m.get(k) ?? { key: k, id: r.outcome_id, prior: r.prior, number: r.number, text: r.outcome_text, subject: r.subject, grade: r.grade, earned: 0, possible: 0, measured: 0, per: new Map<string, Sum>() };
    const p = c.per.get(r.section) ?? { earned: 0, possible: 0 };
    c.per.set(r.section, { earned: p.earned + r.earned, possible: p.possible + r.possible });
    m.set(k, { ...c, earned: c.earned + r.earned, possible: c.possible + r.possible, measured: c.measured + r.students });
  }
  return [...m.values()].map(({ earned, possible, per, ...o }) => { const rate = masteryRate({ earned, possible }); return { ...o, rate, mastered: rate !== null && isMastered(rate, threshold), sections: [...per].map(([section, sum]) => ({ section, rate: masteryRate(sum) })).sort((a, b) => arSort(a.section, b.section)) }; })
    .sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101) || arSort(a.subject, b.subject) || a.grade - b.grade || arSort(a.number, b.number));
}
/** تحليل النواتج التي فيها خلل: نوع الخلل، والفصول المتأثرة، والأسئلة التي قاستها. */
export function gapAnalysis(table: OutcomeRow[], data: FileData, followup: Pick<Followup, 'gaps' | 'actions'>, s: Scope, threshold: number) {
  const tests = baseTests(data, s), actions = scopedActions(data, followup, s);
  const gap = (o: OutcomeRow) => o.rate !== null && !o.mastered;
  return table.filter(gap).map((o) => {
    const same = (x: { subject: string; grade: number; outcome_id: string; prior: boolean }) => x.subject === o.subject && x.grade === o.grade && x.outcome_id === o.id && x.prior === o.prior;
    const weak = followup.gaps.filter((g) => tests.has(g.test_id) && inSection(s, g.section) && same(g)).reduce((n, g) => n + g.weak, 0);
    const kind: GapKind | null = gapKind(weak, o.measured);
    const questions = [...tests.values()].filter((t) => t.subject === o.subject && t.grade === o.grade).flatMap((t) => t.questions.flatMap((q, i) => (q.outcomes.some((x) => x.id === o.id && x.prior === o.prior) ? [{ test: t.title, index: i + 1, text: q.text, marks: q.marks }] : [])));
    return { ...o, weak, kind, cumulative: table.some((x) => x.id === o.id && x.subject === o.subject && x.grade === o.grade && x.prior !== o.prior && gap(x)), affected: o.sections.filter((x) => x.rate !== null && !isMastered(x.rate, threshold)), questions, actions: actions.filter(same).length };
  });
}

/** توصيات تُستخرج من بيانات الملف نفسها. */
export function recommendations(analysis: ReturnType<typeof gapAnalysis>, actions: RemedyAction[], threshold: number, today: string): string[] {
  const nums = (v: string[]) => [...new Set(v)].sort(arSort).join('، '), out: string[] = [];
  const add = (v: string[], text: (n: string) => string) => { if (v.length) out.push(text(nums(v))); };
  add(analysis.filter((o) => o.kind === 'general').map((o) => o.number), (n) => `إعادة تدريس النواتج (${n}) للفصول المتأثرة، لأن أغلب الطلاب لم يتقنوها.`);
  add(analysis.filter((o) => o.kind === 'partial').map((o) => o.number), (n) => `تكوين مجموعات علاجية للنواتج (${n}) للطلاب الذين لم يتقنوها.`);
  add(analysis.filter((o) => o.kind === 'individual').map((o) => o.number), (n) => `إعداد خطط علاجية فردية للنواتج (${n}).`);
  add(analysis.filter((o) => o.cumulative).map((o) => o.number), (n) => `بدء علاج النواتج (${n}) من مستوى الصف السابق، لأن الخلل فيها متراكم.`);
  add(analysis.filter((o) => !o.actions).map((o) => o.number), (n) => `إنشاء إجراء علاجي للنواتج (${n}) التي لم يُتخذ لها إجراء بعد.`);
  add(actions.filter((a) => !a.after.length && a.remeasure_date < today).map((a) => a.number), (n) => `تنفيذ إعادة القياس التي تجاوزت موعدها للنواتج (${n}).`);
  add(actions.filter((a) => { const c = actionComparison(a, threshold); return c.after !== null && c.after < threshold; }).map((a) => a.number), (n) => `استمرار العلاج للنواتج (${n}) التي لم تبلغ حد الإتقان بعد إعادة القياس.`);
  return out.length ? out : ['الاستمرار في المتابعة الدورية للنواتج وتعزيز ما تحقق من إتقان.'];
}

/** معلمو النطاق من إسناد المواد؛ يُكتب الاسم في التوقيع إذا كان معلمًا واحدًا. */
export function scopeTeachers(data: FileData, s: Scope) {
  const tests = new Set(scopedTests(data, s).map((t) => t.id));
  return [...new Set(data.sections.filter((x) => tests.has(x.test_id) && inSection(s, x.section)).flatMap((x) => x.teachers))].sort(arSort);
}

/** تقسيم المستند إلى صفحات PDF عند نهايات الصفوف والفقرات، حتى لا يُقطع سطر بين صفحتين؛ `forced` فواصل إلزامية كنهاية الغلاف. */
export function pageSlices(bottoms: number[], total: number, page: number, forced: number[] = []): [number, number][] {
  const out: [number, number][] = [], marks = [...new Set(bottoms)].sort((a, b) => a - b);
  let start = 0;
  while (start < total && page > 0) {
    const limit = Math.min(start + page, total);
    const must = forced.filter((f) => f > start && f <= limit).sort((a, b) => a - b)[0];
    const fit = limit === total ? total : marks.filter((b) => b > start && b <= limit).pop();
    const end = must ?? fit ?? limit;
    out.push([start, end]);
    start = end;
  }
  return out;
}
