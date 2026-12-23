import { z } from 'zod';
import type { GapKind } from './diagnostic-diagnosis';

export const ACTION_KINDS = { reteach: 'إعادة تدريس للفصل', group: 'مجموعة علاجية', individual: 'خطة علاجية فردية' } as const;
export type ActionKind = keyof typeof ACTION_KINDS;
export const kindForGap = (g: GapKind): ActionKind => (g === 'general' ? 'reteach' : g === 'partial' ? 'group' : 'individual');
export const ACTION_STATUSES = { pending: 'لم يبدأ', active: 'جارٍ', done: 'منتهٍ' } as const;
export type ActionStatus = keyof typeof ACTION_STATUSES;
export const PLAN_SOURCE = 'اختبار تشخيصي';

const student = z.object({ id: z.string(), name: z.string(), rate: z.number().nullable() });
const gap = z.object({ test_id: z.string(), title: z.string(), subject: z.string(), grade: z.number(), section: z.string(), outcome_id: z.string(), prior: z.boolean(), rate: z.number(), measured: z.number(), weak: z.number(), first_at: z.string(), students: z.array(student), number: z.string(), text: z.string(), teachers: z.array(z.string()) });
const action = z.object({ id: z.string(), test_id: z.string(), title: z.string(), subject: z.string(), grade: z.number(), section: z.string(), outcome_id: z.string(), prior: z.boolean(), number: z.string(), text: z.string(), kind: z.enum(['reteach', 'group', 'individual']), students: z.array(student), rate: z.number().nullable(), threshold: z.number(), responsible: z.string(), start_date: z.string(), remeasure_date: z.string(), status: z.enum(['pending', 'active', 'done']), version: z.number(), created_at: z.string(), plans: z.record(z.string(), z.unknown()), remeasure: z.object({ id: z.string(), title: z.string(), status: z.string(), applied: z.boolean() }).nullable(), after: z.array(z.object({ id: z.string(), rate: z.number() })) });
export const followup = z.object({ threshold: z.number(), manage: z.boolean(), gaps: z.array(gap), actions: z.array(action) });
export type Followup = z.infer<typeof followup>;
export type Gap = z.infer<typeof gap>;
export type RemedyAction = z.infer<typeof action>;

const sameTarget = (a: { test_id: string; section: string; outcome_id: string; prior: boolean }, b: typeof a) => a.test_id === b.test_id && a.section === b.section && a.outcome_id === b.outcome_id && a.prior === b.prior;
export const actionsFor = (g: Pick<Gap, 'test_id' | 'section' | 'outcome_id' | 'prior'>, actions: RemedyAction[]) => actions.filter((a) => sameTarget(a, g));

export type Change = 'improved' | 'same' | 'declined';
/** مقارنة قبل العلاج وبعده: تحسّن أو ثابت أو تراجع؛ ومن وصل إلى الحد بعد أن كان دونه «متقن بعد العلاج». */
export function compareRates(before: number | null, after: number | null, threshold: number): { change: Change | null; label: string } {
  if (before === null || after === null) return { change: null, label: 'لم يُقَس بعد' };
  const change: Change = after > before ? 'improved' : after < before ? 'declined' : 'same';
  if (before < threshold && after >= threshold) return { change, label: 'متقن بعد العلاج' };
  return { change, label: change === 'improved' ? 'تحسّن' : change === 'declined' ? 'تراجع' : 'ثابت' };
}
const mean = (v: number[]) => (v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null);
/** مقارنة الإجراء لكل طالب، وللناتج على الطلاب الذين قيسوا قبل العلاج وبعده معًا. */
export function actionComparison(a: Pick<RemedyAction, 'students' | 'after'>, threshold: number) {
  const after = new Map(a.after.map((x) => [x.id, x.rate]));
  const rows = a.students.map((s) => { const post = after.get(s.id) ?? null; return { id: s.id, name: s.name, before: s.rate, after: post, ...compareRates(s.rate, post, threshold) }; });
  const both = rows.filter((r) => r.before !== null && r.after !== null);
  const before = mean(both.map((r) => r.before as number)), post = mean(both.map((r) => r.after as number));
  return { rows, measured: both.length, before, after: post, ...compareRates(before, post, threshold), masteredAfter: rows.filter((r) => r.label === 'متقن بعد العلاج').length };
}

const day = (iso: string) => Math.floor(Date.parse(iso.slice(0, 10)) / 86400000);
export type Alert = { key: string; type: 'no-action' | 'overdue'; text: string; subject: string; grade: number; section: string };
/** تنبيهان: ناتج فيه خلل مرّ عليه أسبوع دون إجراء، وإجراء تجاوز تاريخ إعادة القياس دون نتائج بعد العلاج. */
export function followupAlerts(data: Pick<Followup, 'gaps' | 'actions'>, today: string): Alert[] {
  const none = data.gaps.filter((g) => !actionsFor(g, data.actions).length && day(today) - day(g.first_at) >= 7).map((g): Alert => ({ key: `n:${g.test_id}:${g.section}:${g.outcome_id}:${g.prior}`, type: 'no-action', subject: g.subject, grade: g.grade, section: g.section, text: `الناتج ${g.number} فيه خلل منذ أكثر من أسبوع ولم يُنشأ له إجراء علاجي` }));
  const late = data.actions.filter((a) => !a.after.length && day(a.remeasure_date) < day(today)).map((a): Alert => ({ key: `o:${a.id}`, type: 'overdue', subject: a.subject, grade: a.grade, section: a.section, text: `إجراء الناتج ${a.number} (${ACTION_KINDS[a.kind]}) تجاوز تاريخ إعادة القياس ${a.remeasure_date}` }));
  return [...late, ...none];
}

/** لوحة الوكيل: لكل معلم ومادة عدد النواتج التي فيها خلل، وكم منها عولج (إجراء منتهٍ)، وكم أُتقن بعد العلاج. */
export function teacherBoard(data: Followup) {
  const m = new Map<string, { teacher: string; subject: string; gaps: number; treated: number; mastered: number }>();
  for (const g of data.gaps) {
    const acts = actionsFor(g, data.actions);
    const treated = acts.some((a) => a.status === 'done');
    const mastered = acts.some((a) => { const c = actionComparison(a, data.threshold); return c.after !== null && c.after >= data.threshold; });
    for (const teacher of g.teachers.length ? g.teachers : ['غير مسند']) {
      const k = `${teacher}|${g.subject}`, r = m.get(k) ?? { teacher, subject: g.subject, gaps: 0, treated: 0, mastered: 0 };
      m.set(k, { ...r, gaps: r.gaps + 1, treated: r.treated + Number(treated), mastered: r.mastered + Number(mastered) });
    }
  }
  return [...m.values()].sort((a, b) => b.gaps - b.treated - (a.gaps - a.treated) || a.teacher.localeCompare(b.teacher, 'ar'));
}

/** طلاب الإجراء بصيغة قياس الأثر القبلي والبعدي (نسب من ١٠٠). */
export const impactStudents = (a: Pick<RemedyAction, 'students' | 'after'>) => actionComparison(a, 0).rows.filter((r) => r.before !== null && r.after !== null).map((r) => ({ name: r.name, pre: String(r.before), post: String(r.after) }));
