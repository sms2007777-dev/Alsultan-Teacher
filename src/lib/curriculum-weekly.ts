/** المتابعة الأسبوعية والتراكمية لتنفيذ المنهج — حسابات نقية من التوزيعات والتنفيذ المحفوظ */
export type WStatus = "full" | "partial" | "not" | "postponed" | "ahead";
export type WLesson = { id: string; plan_id: string; periods: number };
export type WExec = { lesson_id: string; status: WStatus; exec_date: string; updated_at: string };
/** درس مع رقم أسبوعه في التقويم (null = بلا موعد) */
export type Dated = { lesson: WLesson; week: number | null };

export const isDone = (e?: WExec) => !!e && (e.status === "full" || e.status === "ahead");
export const credit = (e?: WExec) => (!e ? 0 : isDone(e) ? 1 : e.status === "partial" ? 0.5 : 0);

export type TeacherWeek = { due: number; recorded: number; done: number; partial: number; carried: number; state: "complete" | "partial" | "none" | "empty"; pct: number; lastUpdate: string | null };

/** حالة المعلم في أسبوع: دروس الأسبوع نفسه + المتبقي غير المنفذ من الأسابيع السابقة */
export function teacherWeek(items: Dated[], execs: Map<string, WExec>, week: number): TeacherWeek {
  const cur = items.filter((d) => d.week === week);
  const carried = items.filter((d) => d.week != null && d.week < week && !isDone(execs.get(d.lesson.id))).length;
  const recorded = cur.filter((d) => execs.has(d.lesson.id)).length;
  const done = cur.filter((d) => isDone(execs.get(d.lesson.id))).length;
  const partial = cur.filter((d) => execs.get(d.lesson.id)?.status === "partial").length;
  const pct = cur.length ? Math.round((cur.reduce((n, d) => n + credit(execs.get(d.lesson.id)), 0) / cur.length) * 100) : 0;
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
    const executed = items.reduce((n, d) => { const e = execs.get(d.lesson.id); if (!e) return n; if (d.week != null && d.week <= w.number) return n + credit(e); return n + (e.exec_date <= w.end && isDone(e) ? 1 : 0); }, 0);
    const wk = items.filter((d) => d.week === w.number);
    const weekPct = wk.length ? Math.round((wk.reduce((n, d) => n + credit(execs.get(d.lesson.id)), 0) / wk.length) * 100) : 0;
    const lag = Math.max(0, planned - executed);
    return { week: w.number, planned, executed, plannedPct: Math.round((planned / total) * 100), executedPct: Math.round((executed / total) * 100), lag, weekPct, late: lag > 0 };
  });
}
