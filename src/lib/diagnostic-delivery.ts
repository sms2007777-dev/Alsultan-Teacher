import { z } from 'zod';
import type { ExamPart } from './omr-layout';
export const METHODS = [{ value: 'paper', label: 'ورقي OMR' }, { value: 'electronic', label: 'إلكتروني من الجوال' }, { value: 'manual', label: 'رصد يدوي' }] as const;
export const methodLabel = (m: string) => METHODS.find((x) => x.value === m)?.label ?? m;
export const difficultyLabel = (rate: number | null) => rate === null ? 'لم تُقَس بعد' : rate < 30 ? 'صعب جدًا' : rate > 70 ? 'سهل جدًا' : 'متوازن';
export const deliveryQuestion = z.object({ id: z.string(), text: z.string(), marks: z.number(), type: z.string(), options: z.array(z.string()), correct: z.number().nullable(), bank_id: z.string().nullable(), outcomes: z.array(z.object({ id: z.string(), prior: z.boolean(), number: z.string(), text: z.string() })) });
export type DeliveryQuestion = z.infer<typeof deliveryQuestion>;
export const applicationDetail = z.object({ application: z.object({ id: z.string(), title: z.string(), subject: z.string(), grade: z.number(), academic_year: z.number(), methods: z.array(z.string()), questions: z.array(deliveryQuestion) }), students: z.array(z.object({ id: z.string(), name: z.string(), section: z.string(), attempt: z.object({ id: z.string(), method: z.string(), version: z.number(), scores: z.record(z.string(), z.number().nullable()), answers: z.record(z.string(), z.unknown()) }).nullable() })) });
export type ApplicationDetail = z.infer<typeof applicationDetail>;
export const studentTest = z.object({ title: z.string(), subject: z.string(), name: z.string(), grade: z.number(), questions: z.array(deliveryQuestion.omit({ correct: true, bank_id: true, outcomes: true })), answered: z.boolean(), result: z.object({ method: z.string(), scores: z.record(z.string(), z.number().nullable()) }).nullable() });
export type StudentTest = z.infer<typeof studentTest>;
export type QuestionConfig = { id: string; type: string; options: string[]; correct: number | null };
export function configProblems(config: QuestionConfig[]): string[] {
 return config.flatMap((q, i) => q.type === 'essay' ? [] : q.options.length < 2 || q.options.length > 5 || q.options.some((o) => !o.trim()) || q.correct === null || q.correct < 0 || q.correct >= q.options.length ? [`أكمل خيارات السؤال ${i + 1} وإجابته الصحيحة`] : []);
}
/** تستخدم ورقة OMR ومحركها النواتج والدرجات نفسها، بالترتيب نفسه للأسئلة الموضوعية. */
export function deliveryPart(questions: DeliveryQuestion[], subject: string): ExamPart {
 const qs = questions.filter((q) => q.type !== 'essay');
 return { id: 'diagnostic', subject, question_count: qs.length, answer_key: qs.map((q) => ({ answer: q.correct, points: q.marks, skill: '', outcome: q.outcomes.map((o) => `${o.number} — ${o.text}`).join('، ') })) };
}
export function scoreSummary(scores: Record<string, number | null>, questions: Pick<DeliveryQuestion, 'id' | 'marks'>[]) {
 const total = questions.reduce((n, q) => n + (scores[q.id] ?? 0), 0);
 const missing = questions.filter((q) => scores[q.id] === undefined || scores[q.id] === null).length;
 return { total, maximum: questions.reduce((n, q) => n + q.marks, 0), missing };
}
