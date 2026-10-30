import { supabase } from "@/integrations/supabase/client";
import { pct, SOURCES, type Block, type SourceKey } from "./school-reports";

export type Range = { from: string | null; to: string | null };
type Q = { gte: (c: string, v: string) => Q; lte: (c: string, v: string) => Q; in: (c: string, v: string[]) => Q };

const title = (k: SourceKey) => SOURCES.find((s) => s.key === k)?.label ?? k;
function rng<X>(q: X, col: string, r: Range): X {
  let x = q as unknown as Q;
  if (r.from) x = x.gte(col, r.from);
  if (r.to) x = x.lte(col, r.to);
  return x as unknown as X;
}
function byT<X>(q: X, ids: string[], col = "teacher_id"): X {
  return ids.length ? ((q as unknown as Q).in(col, ids) as unknown as X) : q;
}
const groupCount = (arr: string[]) => {
  const m = new Map<string, number>();
  arr.forEach((x) => m.set(x || "غير محدد", (m.get(x || "غير محدد") ?? 0) + 1));
  return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 10);
};
const r1 = (n: number) => Math.round(n * 10) / 10;

/** يجلب بيانات مصدر واحد من جداول المنصة الفعلية (تخضع لصلاحيات المستخدم). */
export async function fetchBlock(key: SourceKey, r: Range, teacherIds: string[]): Promise<Block> {
  const base: Block = { key, title: title(key), count: 0, metrics: [], rates: [], chart: [] };
  switch (key) {
    case "results": {
      let q = supabase.from("result_analyses").select("subject, grade, exam_type, max_score, thresholds, students, teacher_ids");
      q = rng(q, "exam_date", r);
      const { data } = await q;
      let rows = data ?? [];
      if (teacherIds.length) rows = rows.filter((x) => (x.teacher_ids ?? []).some((t: string) => teacherIds.includes(t)));
      let n = 0, sum = 0, strug = 0, exc = 0;
      const bySub = new Map<string, { s: number; n: number }>();
      for (const a of rows) {
        const max = Number(a.max_score) || 0; if (!max) continue;
        const th = (a.thresholds ?? {}) as { struggling?: number };
        for (const s of ((a.students ?? []) as { score?: number | null }[])) {
          if (s.score == null || !Number.isFinite(Number(s.score))) continue;
          const p = (Number(s.score) / max) * 100;
          n++; sum += p; if (p < (th.struggling ?? 50)) strug++; if (p >= 90) exc++;
          const g = bySub.get(a.subject) ?? { s: 0, n: 0 }; g.s += p; g.n++; bySub.set(a.subject, g);
        }
      }
      return { ...base, count: rows.length,
        metrics: [{ label: "تحليلات", value: rows.length }, { label: "درجات طلاب", value: n }, { label: "متوسط الأداء", value: r1(n ? sum / n : 0), unit: "٪" }, { label: "متفوقون (٩٠٪+)", value: exc }, { label: "متعثرون", value: strug }],
        rates: [{ label: "متوسط الأداء", pct: n ? sum / n : NaN, goodHigh: true }, { label: "نسبة المتعثرين", pct: pct(strug, n), goodHigh: false }],
        chart: [...bySub].map(([label, g]) => ({ label, value: r1(g.s / g.n) })),
        table: { head: ["المادة", "متوسط الأداء ٪", "عدد الدرجات"], rows: [...bySub].map(([s, g]) => [s, r1(g.s / g.n), g.n]) } };
    }
    case "remedial": {
      const { data } = await rng(supabase.from("remedial_plans").select("subject, grade"), "plan_date", r);
      const rows = data ?? [];
      return { ...base, count: rows.length, metrics: [{ label: "خطط علاجية", value: rows.length }], chart: groupCount(rows.map((x) => x.subject)) };
    }
    case "attendance": {
      const [{ data: ab }, { data: la }, tc] = await Promise.all([
        byT(rng(supabase.from("teacher_absences").select("teacher_id, excused"), "absence_date", r), teacherIds),
        byT(rng(supabase.from("teacher_lateness").select("teacher_id, minutes, excused"), "late_date", r), teacherIds),
        supabase.from("teachers").select("id", { count: "exact", head: true }),
      ]);
      const a = ab ?? [], l = la ?? [];
      const exA = a.filter((x) => x.excused).length;
      const mins = l.reduce((s, x) => s + (x.minutes ?? 0), 0);
      const people = new Set([...a, ...l].map((x) => x.teacher_id)).size;
      const total = teacherIds.length || tc.count || 0;
      return { ...base, count: a.length + l.length,
        metrics: [{ label: "أيام غياب", value: a.length }, { label: "غياب بعذر", value: exA }, { label: "حالات تأخر", value: l.length }, { label: "دقائق التأخر", value: mins }, { label: "منسوبون لديهم حالات", value: people }],
        rates: [{ label: "نسبة الغياب بعذر", pct: pct(exA, a.length), goodHigh: true }, { label: "نسبة المنسوبين المنضبطين", pct: total ? pct(total - people, total) : NaN, goodHigh: true }],
        chart: [{ label: "غياب بعذر", value: exA }, { label: "غياب بدون عذر", value: a.length - exA }, { label: "تأخر", value: l.length }] };
    }
    case "visits": {
      const { data } = await byT(rng(supabase.from("class_visits").select("teacher_id, subject, total, max_total"), "visit_date", r), teacherIds);
      const rows = (data ?? []).filter((x) => Number(x.max_total) > 0);
      const ps = rows.map((x) => (Number(x.total) / Number(x.max_total)) * 100);
      const avg = ps.length ? ps.reduce((s, x) => s + x, 0) / ps.length : NaN;
      const bySub = new Map<string, number[]>();
      rows.forEach((x, i) => bySub.set(x.subject || "غير محدد", [...(bySub.get(x.subject || "غير محدد") ?? []), ps[i]!]));
      return { ...base, count: (data ?? []).length,
        metrics: [{ label: "زيارات", value: (data ?? []).length }, { label: "معلمون مزارون", value: new Set((data ?? []).map((x) => x.teacher_id)).size }, { label: "متوسط التقييم", value: r1(Number.isFinite(avg) ? avg : 0), unit: "٪" }],
        rates: [{ label: "متوسط تقييم الزيارات", pct: avg, goodHigh: true }],
        chart: [...bySub].map(([label, v]) => ({ label, value: r1(v.reduce((s, x) => s + x, 0) / v.length) })) };
    }
    case "curriculum": {
      const { data } = await rng(supabase.from("curriculum_executions").select("status"), "exec_date", r);
      const rows = data ?? [];
      const done = rows.filter((x) => x.status === "full" || x.status === "ahead").length;
      const part = rows.filter((x) => x.status === "partial").length;
      const lab: Record<string, string> = { full: "منفذ", ahead: "متقدم", partial: "جزئي", not: "غير منفذ", postponed: "مؤجل" };
      return { ...base, count: rows.length,
        metrics: [{ label: "دروس مرصودة", value: rows.length }, { label: "منفذة", value: done }, { label: "جزئية", value: part }],
        rates: [{ label: "نسبة التنفيذ", pct: pct(done, rows.length), goodHigh: true }],
        chart: groupCount(rows.map((x) => lab[x.status] ?? x.status)) };
    }
    case "pd": {
      const [{ data: p }, { data: w }] = await Promise.all([
        byT(rng(supabase.from("pd_programs").select("teacher_id, duration, duration_unit, program_type"), "date_from", r), teacherIds),
        rng(supabase.from("pd_workshops").select("kind, attendees"), "exec_date", r),
      ]);
      const progs = p ?? [], ws = w ?? [];
      const hours = progs.reduce((s, x) => s + (x.duration_unit === "hours" ? Number(x.duration) || 0 : (Number(x.duration) || 0) * 5), 0);
      const att = ws.reduce((s, x) => s + (Array.isArray(x.attendees) ? x.attendees.length : 0), 0);
      return { ...base, count: progs.length + ws.length,
        metrics: [{ label: "برامج مسجلة", value: progs.length }, { label: "ساعات تدريبية", value: r1(hours) }, { label: "ورش ودورات داخلية", value: ws.length }, { label: "حضور الورش", value: att }],
        chart: groupCount(progs.map((x) => x.program_type)) };
    }
    case "recognition": {
      const { data } = await byT(rng(supabase.from("recognitions").select("teacher_id, kind"), "rec_date", r), teacherIds);
      const rows = data ?? [];
      return { ...base, count: rows.length, metrics: [{ label: "حالات تكريم", value: rows.length }, { label: "مكرَّمون", value: new Set(rows.map((x) => x.teacher_id)).size }], chart: groupCount(rows.map((x) => x.kind)) };
    }
    case "meetings": {
      const [{ data: c }, { data: p }] = await Promise.all([
        rng(supabase.from("committee_meetings").select("committee_code"), "meeting_date", r),
        rng(supabase.from("plc_meetings").select("status"), "meeting_date", r),
      ]);
      const pl = p ?? [];
      const doneP = pl.filter((x) => x.status === "done" || x.status === "completed").length;
      return { ...base, count: (c ?? []).length + pl.length,
        metrics: [{ label: "اجتماعات اللجان", value: (c ?? []).length }, { label: "لقاءات مجتمعات التعلم", value: pl.length }, { label: "لقاءات منفذة", value: doneP }],
        rates: pl.length ? [{ label: "نسبة تنفيذ اللقاءات", pct: pct(doneP, pl.length), goodHigh: true }] : [],
        chart: groupCount((c ?? []).map((x) => x.committee_code)) };
    }
    case "assignments": {
      const { data } = await rng(supabase.from("assignments").select("task, end_date"), "start_date", r);
      const rows = data ?? [];
      const today = new Date().toISOString().slice(0, 10);
      const active = rows.filter((x) => !x.end_date || x.end_date >= today).length;
      return { ...base, count: rows.length, metrics: [{ label: "قرارات تكليف", value: rows.length }, { label: "نشطة", value: active }], chart: groupCount(rows.map((x) => x.task)) };
    }
    case "delivery": {
      const { data } = await rng(supabase.from("delivery_followups").select("title, entries"), "followup_date", r);
      const rows = data ?? [];
      let tot = 0, done = 0;
      const chart = rows.map((x) => {
        const e = (Array.isArray(x.entries) ? x.entries : []) as { status?: string }[];
        const d = e.filter((y) => y.status === "done" || y.status === "delivered").length;
        tot += e.length; done += d;
        return { label: x.title, value: r1(pct(d, e.length) || 0) };
      });
      return { ...base, count: rows.length, metrics: [{ label: "بنود متابعة", value: rows.length }, { label: "نسبة الإنجاز الكلية", value: r1(pct(done, tot) || 0), unit: "٪" }],
        rates: [{ label: "نسبة الإنجاز والتسليم", pct: pct(done, tot), goodHigh: true }], chart };
    }
    case "circulars": {
      const { data } = await rng(supabase.from("circulars").select("audience"), "circular_date", r);
      const rows = data ?? [];
      return { ...base, count: rows.length, metrics: [{ label: "تعاميم صادرة", value: rows.length }], chart: groupCount(rows.map((x) => x.audience)) };
    }
  }
}
