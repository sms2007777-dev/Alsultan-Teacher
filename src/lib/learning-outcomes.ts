import { z } from 'zod';

export type OutcomeRow = { number: string; text: string; domain: string };
export type SavedOutcome = OutcomeRow & { id: string; active: boolean; sort: number };
export const extractedOutcomes = z.object({ rows: z.array(z.object({ number: z.string(), text: z.string(), domain: z.string() })) });
export const OUTCOME_LIMITS = { number: 40, text: 2000, domain: 200, rows: 1500 } as const;
export const KNOWN_SUBJECTS = ['لغتي', 'الرياضيات', 'العلوم', 'الدراسات الإسلامية', 'الدراسات الاجتماعية', 'اللغة الإنجليزية', 'المهارات الرقمية', 'المهارات الحياتية والأسرية', 'التربية الفنية', 'التربية البدنية'];

const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
/** مطابق لدالة قاعدة البيانات learning_outcome_key: رقم الناتج هو هويته داخل المادة. */
export const outcomeKey = (number: string) => latin(number.replace(/\s+/g, '')).toLowerCase();
export const subjectKey = (subject: string) => subject.trim().replace(/\s+/g, ' ').toLowerCase();
const tidy = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const cleanOutcome = (r: Partial<OutcomeRow>): OutcomeRow => ({ number: tidy(r.number), text: tidy(r.text), domain: tidy(r.domain) });

export function readOutcomeRows(value: unknown): OutcomeRow[] {
  return Array.isArray(value) ? value.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object').map((x) => cleanOutcome({ number: x['number'] as string, text: x['text'] as string, domain: x['domain'] as string })) : [];
}

/** يجمع صفحات الملف: المجال الفارغ يتبع ما قبله، والناتج المكرر حرفيًا بين الصفحات يُحفظ مرة واحدة؛ لا يُخترع رقم ولا نص. */
export function mergeExtracted(batches: OutcomeRow[][]): OutcomeRow[] {
  const out: OutcomeRow[] = [];
  const seen = new Set<string>();
  let domain = '';
  for (const raw of batches.flat()) {
    const r = cleanOutcome(raw);
    if (!r.text) continue;
    if (r.domain) domain = r.domain; else r.domain = domain;
    const id = `${outcomeKey(r.number)}|${r.text}`;
    if (r.number && seen.has(id)) continue;
    seen.add(id); out.push(r);
  }
  return out;
}

/** ما يمنع الحفظ والاعتماد، بالترتيب الذي يراه المراجع. */
export function draftProblems(rows: OutcomeRow[]): string[] {
  const problems: string[] = [];
  if (!rows.length) problems.push('القائمة فارغة');
  if (rows.length > OUTCOME_LIMITS.rows) problems.push('عدد النواتج أكبر من المسموح');
  const count = new Map<string, number>();
  rows.forEach((raw, i) => {
    const r = cleanOutcome(raw);
    if (!r.number) problems.push(`الصف ${i + 1}: رقم الناتج فارغ`);
    else count.set(outcomeKey(r.number), (count.get(outcomeKey(r.number)) ?? 0) + 1);
    if (!r.text) problems.push(`الصف ${i + 1}: نص الناتج فارغ`);
    if (r.number.length > OUTCOME_LIMITS.number || r.text.length > OUTCOME_LIMITS.text || r.domain.length > OUTCOME_LIMITS.domain) problems.push(`الصف ${i + 1}: النص أطول من المسموح`);
  });
  const dup = [...new Set(rows.map((r) => cleanOutcome(r).number).filter((n) => n && (count.get(outcomeKey(n)) ?? 0) > 1))];
  if (dup.length) problems.push(`أرقام مكررة: ${dup.join('، ')}`);
  return problems;
}

export type OutcomeDiff = { added: OutcomeRow[]; changed: { before: SavedOutcome; after: OutcomeRow }[]; removed: SavedOutcome[]; restored: OutcomeRow[]; unchanged: number };
/** الفروق قبل الاعتماد: المطابقة برقم الناتج، والتعديل هو تغيّر النص أو المجال، والموقوف العائد يُعاد تفعيله. */
export function diffOutcomes(current: SavedOutcome[], draft: OutcomeRow[]): OutcomeDiff {
  const byKey = new Map(current.map((o) => [outcomeKey(o.number), o]));
  const diff: OutcomeDiff = { added: [], changed: [], removed: [], restored: [], unchanged: 0 };
  const kept = new Set<string>();
  for (const raw of draft) {
    const r = cleanOutcome(raw);
    if (!r.number) continue;
    const k = outcomeKey(r.number);
    if (kept.has(k)) continue;
    kept.add(k);
    const old = byKey.get(k);
    if (!old) diff.added.push(r);
    else if (!old.active) diff.restored.push(r);
    else if (tidy(old.text) !== r.text || tidy(old.domain) !== r.domain) diff.changed.push({ before: old, after: r });
    else diff.unchanged += 1;
  }
  diff.removed = current.filter((o) => o.active && !kept.has(outcomeKey(o.number)));
  return diff;
}
