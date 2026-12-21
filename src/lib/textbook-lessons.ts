import { z } from 'zod';

export const GRADES = [1, 2, 3, 4, 5, 6] as const;
const GRADE_NAMES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];
export const gradeName = (grade: number) => `الصف ${GRADE_NAMES[grade - 1] ?? grade}`;
export const DEPTHS = [{ value: 'intro', label: 'تمهيدي' }, { value: 'expand', label: 'توسّع' }, { value: 'deepen', label: 'تعمّق' }] as const;
export type Depth = (typeof DEPTHS)[number]['value'];
export const depthLabel = (depth: string | null | undefined) => DEPTHS.find((d) => d.value === depth)?.label ?? 'لم يُحدد';
export const LESSON_LIMITS = { unit: 200, title: 300, rows: 600, note: 500 } as const;

export type LessonRow = { id?: string; unit: string; title: string };
export type SavedLesson = { id: string; grade: number; unit: string; title: string; sort: number; active: boolean };
export type GradeDepth = { grade: number; depth: string; note: string };
export const extractedLessons = z.object({ rows: z.array(z.object({ unit: z.string(), title: z.string() })) });

const tidy = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();
/** مطابق لمطابقة قاعدة البيانات في save_textbook_lessons: الدرس هو عنوانه داخل وحدته. */
export const lessonKey = (unit: string, title: string) => `${tidy(unit).toLowerCase()}|${tidy(title).toLowerCase()}`;
export const cleanLesson = (r: LessonRow): LessonRow => ({ ...(r.id ? { id: r.id } : {}), unit: tidy(r.unit), title: tidy(r.title) });

/** يجمع صفحات الفهرس: الوحدة الفارغة تتبع ما قبلها، والدرس المكرر في الوحدة نفسها يُحفظ مرة واحدة. */
export function mergeLessonPages(batches: LessonRow[][]): LessonRow[] {
  const out: LessonRow[] = [];
  const seen = new Set<string>();
  let unit = '';
  for (const raw of batches.flat()) {
    const r = cleanLesson(raw);
    if (!r.title) continue;
    if (r.unit) unit = r.unit; else r.unit = unit;
    const k = lessonKey(r.unit, r.title);
    if (seen.has(k)) continue;
    seen.add(k); out.push(r);
  }
  return out;
}

/** يعطي الصف المستخرج هوية الدرس المحفوظ المطابق له حتى تبقى روابطه بعد إعادة الرفع. */
export function matchLessons(current: SavedLesson[], rows: LessonRow[]): LessonRow[] {
  const free = new Map<string, string>();
  for (const l of [...current].sort((a, b) => Number(b.active) - Number(a.active))) if (!free.has(lessonKey(l.unit, l.title))) free.set(lessonKey(l.unit, l.title), l.id);
  const used = new Set(rows.flatMap((r) => (r.id ? [r.id] : [])));
  return rows.map((raw) => {
    const r = cleanLesson(raw);
    const id = r.id ?? free.get(lessonKey(r.unit, r.title));
    if (!id || (!r.id && used.has(id))) return r;
    used.add(id);
    return { ...r, id };
  });
}

export function lessonProblems(rows: LessonRow[]): string[] {
  const problems: string[] = [];
  if (rows.length > LESSON_LIMITS.rows) problems.push('عدد الدروس أكبر من المسموح');
  const seen = new Set<string>();
  rows.forEach((raw, i) => {
    const r = cleanLesson(raw);
    if (!r.title) { problems.push(`الصف ${i + 1}: عنوان الدرس فارغ`); return; }
    if (r.unit.length > LESSON_LIMITS.unit || r.title.length > LESSON_LIMITS.title) problems.push(`الصف ${i + 1}: النص أطول من المسموح`);
    const k = lessonKey(r.unit, r.title);
    if (seen.has(k)) problems.push(`الدرس «${r.title}» مكرر في الوحدة نفسها`);
    seen.add(k);
  });
  return problems;
}

export type LessonDiff = { added: LessonRow[]; renamed: { before: SavedLesson; after: LessonRow }[]; removed: SavedLesson[]; restored: LessonRow[]; unchanged: number };
/** الفروق قبل الحفظ: الصف الذي يحمل هوية درس محفوظ هو الدرس نفسه ولو تغيّر عنوانه أو وحدته. */
export function diffLessons(current: SavedLesson[], rows: LessonRow[]): LessonDiff {
  const byId = new Map(current.map((l) => [l.id, l]));
  const diff: LessonDiff = { added: [], renamed: [], removed: [], restored: [], unchanged: 0 };
  const kept = new Set<string>();
  for (const r of matchLessons(current, rows)) {
    const old = r.id ? byId.get(r.id) : undefined;
    if (!r.title) continue;
    if (!old) { diff.added.push(r); continue; }
    kept.add(old.id);
    if (!old.active) diff.restored.push(r);
    else if (lessonKey(old.unit, old.title) !== lessonKey(r.unit, r.title)) diff.renamed.push({ before: old, after: r });
    else diff.unchanged += 1;
  }
  diff.removed = current.filter((l) => l.active && !kept.has(l.id));
  return diff;
}

export type JourneyStep = { grade: number; depth: string | null; note: string; lessons: SavedLesson[] };
/** رحلة الناتج في المرحلة: خطوة لكل صف له درس مرتبط، بترتيب الصفوف، مع مستوى العمق المحفوظ لذلك الصف. */
export function outcomeJourney(lessonIds: Iterable<string>, depths: GradeDepth[], lessons: SavedLesson[]): JourneyStep[] {
  const ids = new Set(lessonIds);
  const steps = new Map<number, JourneyStep>();
  for (const l of [...lessons].sort((a, b) => a.grade - b.grade || a.sort - b.sort)) {
    if (!ids.has(l.id)) continue;
    const d = depths.find((x) => x.grade === l.grade);
    const step = steps.get(l.grade) ?? { grade: l.grade, depth: d?.depth ?? null, note: d?.note ?? '', lessons: [] };
    step.lessons.push(l); steps.set(l.grade, step);
  }
  return [...steps.values()];
}

/** ما يمنع حفظ الربط: كل صف مرتبط يحتاج مستوى عمق. */
export function journeyProblems(steps: JourneyStep[]): string[] {
  return steps.flatMap((s) => [
    ...(DEPTHS.some((d) => d.value === s.depth) ? [] : [`حدد مستوى العمق في ${gradeName(s.grade)}`]),
    ...(s.note.length > LESSON_LIMITS.note ? [`وصف ${gradeName(s.grade)} أطول من المسموح`] : []),
  ]);
}

/** ملخص الصفوف في سطر القائمة: «الصف الرابع: تمهيدي». */
export const depthSummary = (depths: { grade: number; depth: string }[]) => [...depths].sort((a, b) => a.grade - b.grade).map((d) => ({ grade: d.grade, text: `${gradeName(d.grade)}: ${depthLabel(d.depth)}` }));
