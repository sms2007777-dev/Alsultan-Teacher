/** المتابعة الأسبوعية والتراكمية لتنفيذ المنهج — حسابات نقية من التوزيعات والتنفيذ المحفوظ */
export type WStatus = "full" | "partial" | "not" | "postponed" | "ahead";
export const STATUS_LABELS = { full: "مطابق تماماً", partial: "مناسب", ahead: "متقدم", not: "متأخر", postponed: "متأخر" } as const;
export const STATUS_OPTIONS: WStatus[] = ["full", "partial", "ahead", "not"];
export const agrees = (e?: { status: string; ahead_agrees?: boolean | null }) => !!e && (e.status === "full" || e.status === "partial" || (e.status === "ahead" && e.ahead_agrees === true));
export const aheadDetail = (e: { status: string; ahead_agrees?: boolean | null | undefined }) => e.status !== "ahead" ? "" : e.ahead_agrees === true ? " — تقدم مناسب (موافق)" : e.ahead_agrees === false ? " — تقدم كبير (غير موافق)" : " — بانتظار مراجعة مقدار التقدم";
export type WLesson = { id: string; plan_id: string; periods: number };
export type WExec = { lesson_id: string; status: WStatus; exec_date: string; updated_at: string; ahead_agrees?: boolean | null };
/** درس مع رقم أسبوعه في التقويم (null = بلا موعد) */
export type Dated = { lesson: WLesson; week: number | null };

export const isDone = agrees;
export const credit = (e?: WExec) => agrees(e) ? 1 : 0;

export type TeacherWeek = { due: number; recorded: number; done: number; partial: number; carried: number; state: "complete" | "partial" | "none" | "empty"; pct: number; lastUpdate: string | null };

/** حالة المعلم في أسبوع: دروس الأسبوع نفسه + المتبقي غير المنفذ من الأسابيع السابقة */
export function teacherWeek(items: Dated[], execs: Map<string, WExec>, week: number): TeacherWeek {
  const cur = items.filter((d) => d.week === week);
  const carried = items.filter((d) => d.week != null && d.week < week && ["not", "postponed"].includes(execs.get(d.lesson.id)?.status ?? "")).length;
  const recorded = cur.filter((d) => execs.has(d.lesson.id)).length;
  const done = cur.filter((d) => isDone(execs.get(d.lesson.id))).length;
  const partial = cur.filter((d) => execs.get(d.lesson.id)?.status === "partial").length;
  const pct = recorded ? Math.round(done / recorded * 100) : 0;
  const state = !cur.length ? "empty" : done === cur.length ? "complete" : recorded === 0 ? "none" : "partial";
  const ups = items.map((d) => execs.get(d.lesson.id)?.updated_at).filter(Boolean) as string[];
  return { due: cur.length, recorded, done, partial, carried, state, pct, lastUpdate: ups.length ? ups.sort().at(-1)! : null };
}

export type CumRow = { week: number; planned: number; executed: number; plannedPct: number; executedPct: number; lag: number; weekPct: number; late: boolean };

/** التراكمي من الأسبوع الأول حتى الأسبوع المحدد: المخطط (الدروس المستحقة) مقابل المنفذ (بحسب تاريخ التنفيذ) */
export function cumulative(items: Dated[], execs: Map<string, WExec>, weeks: { number: number; end: string }[], upTo: number): CumRow[] {
  const total = items.length || 1;
  return weeks.filter((w) => w.number <= upTo).map((w) => {
    const planned = items.filter((d) => d.week != null && d.week <= w.number).length;
    // دروس الأسابيع حتى w بحسب رصدها + الدروس المقدَّمة (موعدها لاحق ونُفذت قبل نهاية الأسبوع)
    const scoped = items.filter((d) => d.week != null && d.week <= w.number);
    const recorded = scoped.filter((d) => execs.has(d.lesson.id)).length;
    const executed = scoped.reduce((n, d) => n + credit(execs.get(d.lesson.id)), 0);
    const wk = items.filter((d) => d.week === w.number);
    const wkRecorded = wk.filter((d) => execs.has(d.lesson.id)).length;
    const weekPct = wkRecorded ? Math.round((wk.reduce((n, d) => n + credit(execs.get(d.lesson.id)), 0) / wkRecorded) * 100) : 0;
    const lag = scoped.filter((d) => ["not", "postponed"].includes(execs.get(d.lesson.id)?.status ?? "")).length;
    return { week: w.number, planned, executed, plannedPct: Math.round((recorded / total) * 100), executedPct: recorded ? Math.round((executed / recorded) * 100) : 0, lag, weekPct, late: lag > 0 };
  });
}

/* ===== التجميع حسب المعلم والمادة والصف ===== */
export type GPlan = { id: string; teacher_id: string; subject: string; grade: string; section: string };
export type GItem<P extends GPlan = GPlan> = Dated & { p: P; l: { id: string; seq: number; title: string; pages: string } };
export type ClassGroup<T extends GItem> = { key: string; teacherId: string; subject: string; grade: string; plans: T["p"][]; rows: { seq: number; title: string; pages: string; week: number | null; items: T[] }[] };
const gnorm = (s: string) => String(s ?? "").replace(/\s+/g, " ").replace(/\s*الكل$/u, "").trim();

/** أسماء الأسبوع المختار فقط، مع تجميع الدرس المتطابق عبر الفصول دون إخفاء اختلاف العناوين. */
export function weekLessonNames<T extends GItem>(items: T[], week: number) {
  const rows = new Map<string, { key: string; title: string; subject: string; grade: string; sections: string[] }>();
  for (const d of items.filter((item) => item.week === week).sort((a, b) => a.l.seq - b.l.seq)) {
    const title = d.l.title.trim();
    const subject = gnorm(d.p.subject), grade = gnorm(d.p.grade);
    const key = JSON.stringify([d.p.teacher_id, subject, grade, title]);
    let row = rows.get(key);
    if (!row) { row = { key, title, subject, grade, sections: [] }; rows.set(key, row); }
    if (!row.sections.includes(d.p.section)) row.sections.push(d.p.section);
  }
  for (const row of rows.values()) row.sections.sort((a, b) => a.localeCompare(b, "ar", { numeric: true }));
  return [...rows.values()];
}

/** يجمع دروس المعلم حسب (المعلم، المادة، الصف): كل مجموعة تضم فصول المعلم المسندة إليه فقط، والدروس تُحاذى بترتيبها */
export function groupClasses<T extends GItem>(list: T[]): ClassGroup<T>[] {
  const m = new Map<string, ClassGroup<T>>();
  for (const d of list) {
    const key = `${d.p.teacher_id}|${gnorm(d.p.subject)}|${gnorm(d.p.grade)}`;
    let g = m.get(key);
    if (!g) { g = { key, teacherId: d.p.teacher_id, subject: d.p.subject, grade: gnorm(d.p.grade), plans: [], rows: [] }; m.set(key, g); }
    if (!g.plans.some((p) => p.id === d.p.id)) g.plans.push(d.p);
    let r = g.rows.find((x) => x.seq === d.l.seq);
    if (!r) { r = { seq: d.l.seq, title: d.l.title, pages: d.l.pages, week: d.week, items: [] }; g.rows.push(r); }
    r.items.push(d);
    if (d.week != null && (r.week == null || d.week < r.week)) r.week = d.week;
  }
  for (const g of m.values()) { g.rows.sort((a, b) => a.seq - b.seq); g.plans.sort((a, b) => String(a.section).localeCompare(String(b.section), "ar", { numeric: true })); }
  return [...m.values()];
}

/** تطبيق جماعي: الكل، أو الفصول غير المعدلة فرديًا فقط */
export function groupTargets<T extends GItem>(items: T[], execs: Map<string, WExec & { edit_mode?: string }>, scope: "all" | "untouched", draftModes: Record<string, string> = {}): T[] {
  if (scope === "all") return items;
  return items.filter((d) => (draftModes[d.l.id] ?? execs.get(d.l.id)?.edit_mode) !== "individual");
}
