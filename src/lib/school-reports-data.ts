import { isoDay } from "@/lib/committee-management";
import { countedAbsences } from "./absence-accountability";
import { supabase } from "@/integrations/supabase/client";
import { pct, SOURCES, type Block, type SourceKey } from "./school-reports";
import { loadGradingVisits } from "./grading-followup-data";
import { gradingSummary, GRADING_RESULTS } from "./grading-followup";
import { agrees, STATUS_LABELS } from "./curriculum-weekly";
import { buildPlans, type AnalysisLike } from "./results-progress";
import { combinedRemedialReportPlans } from "./remedial-report";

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
    case "grading": {
      const [all, { data: directory, error }] = await Promise.all([loadGradingVisits(), supabase.rpc("grading_followup_context")]);
      // Teachers see only their own rows through RLS; supervisors also get the roster denominator.
      const ts = error ? [...new Set(all.map(v => v.teacher_id))].map(id => ({ id, full_name: "سجل المعلم" })) : (directory as unknown as { teachers: { id: string; full_name: string }[] }).teachers;
      const target = teacherIds.length ? ts.filter(t => teacherIds.includes(t.id)) : ts;
      const visits = all.filter(v => (!r.from || v.visit_date >= r.from) && (!r.to || v.visit_date <= r.to) && target.some(t => t.id === v.teacher_id));
      const summary = gradingSummary(target.map(t => t.id), visits);
      return { ...base, count: visits.length,
        metrics: [{ label: "زيارات التصحيح", value: visits.length }, { label: "تمت متابعتهم", value: summary.followed }, { label: "المتبقون", value: summary.remaining }, { label: "يحتاجون متابعة", value: summary.needsFollowup.length }],
        rates: [{ label: "نسبة الملتزمين حسب آخر زيارة", pct: summary.pct ?? NaN, goodHigh: true }],
        chart: [{ label: "ملتزم", value: summary.committed }, { label: "جزئي", value: summary.partial }, { label: "غير ملتزم", value: summary.not }],
        table: { head: ["المعلم", "آخر زيارة", "النتيجة"], rows: target.map(t => { const last = summary.latest.get(t.id); return [t.full_name, last?.visit_date ?? "—", last ? GRADING_RESULTS[last.result].label : "لم تتم المتابعة"]; }) },
      };
    }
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
      const [legacyResult, analysesResult] = await Promise.all([
        rng(supabase.from("remedial_plans").select("student_name, subject, grade, term"), "plan_date", r),
        rng(supabase.from("result_analyses").select("id, title, subject, grade, section, exam_type, exam_date, max_score, thresholds, students, wizard, teacher_ids, created_at"), "exam_date", r),
      ]);
      let analyses = (analysesResult.data ?? []) as unknown as (AnalysisLike & { teacher_ids: string[] })[];
      if (teacherIds.length) analyses = analyses.filter(a => (a.teacher_ids ?? []).some(id => teacherIds.includes(id)));
      const actual = buildPlans(analyses).filter(p => p.type === "rem");
      const rows = combinedRemedialReportPlans(actual, legacyResult.data ?? []);
      return { ...base, count: rows.length, metrics: [{ label: "خطط علاجية ودعم", value: rows.length }, { label: "من تحليل النتائج", value: actual.length }, { label: "سجلات سابقة مستقلة", value: rows.length - actual.length }], chart: groupCount(rows.map(x => x.subject)) };
    }
    case "attendance": {
      const [{ data: ab }, { data: la }, tc] = await Promise.all([
        byT(rng(supabase.from("teacher_absences").select("teacher_id, excused, excuse_note"), "absence_date", r), teacherIds),
        byT(rng(supabase.from("teacher_lateness").select("teacher_id, minutes, excused"), "late_date", r), teacherIds),
        supabase.from("teachers").select("id", { count: "exact", head: true }),
      ]);
      const a = countedAbsences(ab ?? []), l = la ?? [];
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
      const { data } = await rng(supabase.from("curriculum_executions").select("status, ahead_agrees"), "exec_date", r);
      const rows = data ?? [];
      const done = rows.filter(agrees).length;
      const part = rows.filter((x) => x.status === "partial").length;
      const lab: Record<string, string> = STATUS_LABELS;
      return { ...base, count: rows.length,
        metrics: [{ label: "دروس مرصودة", value: rows.length }, { label: "موافقة", value: done }, { label: "مناسب", value: part }],
        rates: [{ label: "نسبة الموافقة", pct: pct(done, rows.length), goodHigh: true }],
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
        supabase.from("committee_sessions").select("starts_at, committee_cycles(name)").eq("status", "done"),
        rng(supabase.from("plc_meetings").select("status"), "meeting_date", r),
      ]);
      const pl = p ?? [];
      const held = (c ?? []).filter((x) => { const day = isoDay(new Date(x.starts_at)); return (!r.from || day >= r.from) && (!r.to || day <= r.to); });
      const doneP = pl.filter((x) => x.status === "done" || x.status === "completed").length;
      return { ...base, count: held.length + pl.length,
        metrics: [{ label: "اجتماعات اللجان", value: held.length }, { label: "لقاءات مجتمعات التعلم", value: pl.length }, { label: "لقاءات منفذة", value: doneP }],
        rates: pl.length ? [{ label: "نسبة تنفيذ اللقاءات", pct: pct(doneP, pl.length), goodHigh: true }] : [],
        chart: groupCount(held.map((x) => x.committee_cycles?.name ?? "لجنة")) };
    }
    case "assignments": {
      const { data } = await rng(supabase.from("assignments").select("task, expires_on"), "start_date", r);
      const rows = data ?? [];
      const today = new Date().toISOString().slice(0, 10);
      const active = rows.filter((x) => !x.expires_on || x.expires_on >= today).length;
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
