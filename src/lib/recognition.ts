import { countedAbsences } from "./absence-accountability";
import { supabase } from "@/integrations/supabase/client";
import { VISIT_TARGET_PER_SEMESTER, semesterFromDate } from "@/lib/visit-exchange";
import { PD_POINTS_TARGET, inYear, participates, pdPoints } from "@/lib/pd-points";

/** محرك التحفيز: كل مؤشر يُعرّف هنا مرة واحدة، وأي مؤشر جديد يضاف إلى INDICATORS. */
export type Period = "day" | "week" | "month";
export type Discipline = { excused_day: number; late_block_min: number; late_block_pts: number };
export const DEFAULT_DISCIPLINE: Discipline = { excused_day: 5, late_block_min: 30, late_block_pts: 5 };
export type Settings = { weights: Record<string, number>; disabled: string[]; threshold: number; cooldown_days: number; discipline: Discipline };
export const DEFAULT_SETTINGS: Settings = { weights: {}, disabled: [], threshold: 80, cooldown_days: 14, discipline: DEFAULT_DISCIPLINE };

type Data = Awaited<ReturnType<typeof loadData>>;
export type Indicator = { key: string; label: string; badge: string; weight: number; score: (tid: string, name: string, d: Data) => number | null };

const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const wv = (v: string) => { const n = Number(v); if (!Number.isNaN(n) && v !== "") return Math.min(1, n / 3); return v === "sent" || v === "done" ? 1 : v === "late" || v === "partial" ? 0.5 : v === "not" || v === "missed" ? 0 : null; };

export const INDICATORS: Indicator[] = [
  { key: "attendance", label: "الانضباط وعدم الغياب", badge: "انضباط تام", weight: 3, score: (t, _, d) => (d.absences.filter((r) => r.teacher_id === t && !r.excused).length ? 0 : 1) },
  { key: "lateness", label: "عدم التأخر", badge: "بلا تأخر", weight: 2, score: (t, _, d) => { const m = d.lateness.filter((r) => r.teacher_id === t && !r.excused).reduce((s, r) => s + (r.minutes || 0), 0); return m === 0 ? 1 : m <= 15 ? 0.5 : 0; } },
  { key: "assembly", label: "حضور الطابور وفاعليته", badge: "طابور فاعل", weight: 1, score: (t, _, d) => (d.assembly.some((r) => r.teacher_id === t && (r.absent || r.inactive)) ? 0 : 1) },
  { key: "discipline", label: "مؤشر الانضباط (الغياب ١٠٠ + التأخر ١٠٠)", badge: "انضباط متميز", weight: 3, score: (t, _, d) => disciplineScore(t, d).total / 200 },
  { key: "visits", label: "نتائج الزيارات الصفية", badge: "زيارة متميزة", weight: 3, score: (t, _, d) => { const v = d.visits.filter((r) => r.teacher_id === t && Number(r.max_total) > 0); return avg(v.map((r) => Number(r.total) / Number(r.max_total))); } },
  { key: "growth", label: "التفاعل مع النمو المهني", badge: "نمو مهني", weight: 1, score: (_, n, d) => (d.pdNames.size ? (d.pdNames.has(n.trim()) ? 1 : 0) : null) },
  { key: "waiting", label: "الالتزام بحصص الانتظار", badge: "التزام بالانتظار", weight: 1, score: (t, _, d) => (d.subs.some((r) => r.substitute_teacher_id === t) ? 1 : null) },
  { key: "madrasati", label: "تنفيذ المهام ورفع الشواهد (مدرستي)", badge: "مهام مدرستي منجزة", weight: 2, score: (t, _, d) => avg(d.madrasati.filter((r) => r.teacher_id === t && r.category !== "note").map((r) => (r.status === "done" ? 1 : r.status === "partial" ? 0.5 : r.status === "missed" ? 0 : -1)).filter((x) => x >= 0)) },
  { key: "plc", label: "نقاط مجتمعات التعلم المهنية المنجزة", badge: "مجتمع مهني", weight: 2, score: (t, _, d) => { const p = plcPoints(t, d); return p ? Math.min(1, p / PLC_TARGET) : null; } },
  { key: "pd_points", label: "نقاط التطوير المهني المستمر (ساعات ٢٥ + المجتمعات المهنية)", badge: "تطوير مهني متميز", weight: 2, score: (t, _, d) => { const p = pdPointsOf(t, d); return p ? Math.min(1, p / PD_POINTS_TARGET) : null; } },
  { key: "evidence", label: "شواهد الأداء الوظيفي ونسبة المدخلات في كل بند", badge: "شواهد أداء مكتملة", weight: 2, score: (t, _, d) => evidencePct(t, d) },
  { key: "accountability", label: "سجل المساءلات (ساعات التأخر وأيام الغياب)", badge: "بلا مساءلات", weight: 3, score: (t, _, d) => { const a = accStats(t, d); return Math.max(0, 1 - a.days * ACC_DAY_PENALTY - (a.minutes / 60) * ACC_HOUR_PENALTY); } },
  { key: "visit_exchange", label: "تبادل الزيارات الصفية (زيارتان بالفصل)", badge: "تبادل زيارات", weight: 1, score: (t, _, d) => Math.min(1, d.exchanges.filter((r) => r.visitor_teacher_id === t).length / VISIT_TARGET_PER_SEMESTER) },
  { key: "work", label: "متابعة أعمال المعلم والتفاعل", badge: "أعمال متميزة", weight: 2, score: (t, _, d) => avg(d.work.filter((r) => r.teacher_id === t).map((r) => wv(r.value)).filter((x): x is number => x !== null)) },
];

/** نقاط المجتمعات: قيادة اجتماع منجز = 2، عضوية = 1. الهدف للحصول على الدرجة الكاملة PLC_TARGET نقاط. */
export const PLC_TARGET = 4;
/** نقاط تراكمية للسنة الميلادية: ساعات التطوير + مكافأة ٢٥ ساعة + المجتمعات المنجزة. */
export function pdPointsOf(t: string, d: Data) { const h = d.pdProgs.filter((p) => p.teacher_id === t).reduce((s, p) => s + Number(p.duration || 0) * (p.duration_unit === "days" ? 5 : 1), 0); return pdPoints(h, d.plcYear.filter((m) => participates(m, t)).length); }
/** الانضباط: الغياب من ١٠٠ (بعذر يخصم لكل يوم، بدون عذر = ٠)، والتأخر من ١٠٠ (خصم لكل كتلة دقائق). المحذوف لا يُحتسب، والتأخر المعذور لا يُحتسب. */
export function disciplineScore(t: string, d: Data) {
  const p = d.settings.discipline;
  const abs = d.absences.filter((r) => r.teacher_id === t);
  const absence = abs.some((r) => !r.excused) ? 0 : Math.max(0, 100 - abs.length * p.excused_day);
  const minutes = d.lateness.filter((r) => r.teacher_id === t && !r.excused).reduce((s, r) => s + (r.minutes || 0), 0);
  const late = Math.max(0, 100 - Math.floor(minutes / Math.max(1, p.late_block_min)) * p.late_block_pts);
  return { absence, late, total: absence + late, pct: Math.round(((absence + late) / 200) * 100), absDays: abs.length, unexcused: abs.filter((r) => !r.excused).length, minutes };
}
export function plcPoints(t: string, d: Data) { return d.plc.reduce((s, r) => s + (r.leader_id === t ? 2 : (r.member_ids ?? []).includes(t) ? 1 : 0), 0); }
/** نسبة الشواهد: لكل بند في نموذج المعلم يكتمل بـ 3 شواهد، والنسبة = متوسط اكتمال البنود. */
export function evidenceItems(t: string, d: Data) {
  const uid = d.teachers.find((x) => x.id === t)?.user_id;
  if (!uid || !d.evItems.length) return null;
  const mine = d.evidence.filter((e) => e.user_id === uid && e.category === "teacher");
  return d.evItems.map((no) => ({ no, count: mine.filter((e) => e.item_no === no).length }));
}
/** المساءلات: كل يوم غياب يخصم ACC_DAY_PENALTY وكل ساعة تأخر/هدر تخصم ACC_HOUR_PENALTY من درجة المؤشر. */
export const ACC_DAY_PENALTY = 0.25;
export const ACC_HOUR_PENALTY = 0.25;
const AR = "٠١٢٣٤٥٦٧٨٩";
export function durationMinutes(raw: string) {
  const s = raw.replace(/[٠-٩]/g, (c) => String(AR.indexOf(c))).trim();
  if (!s) return 0;
  let h = 0; let m = 0;
  if (/ساعتان|ساعتين/.test(s)) h += 2; else if (/ساعة|ساعات/.test(s)) { const n = s.match(/(\d+(?:\.\d+)?)\s*(ساعة|ساعات)/); h += n ? Number(n[1]) : 1; }
  if (/ونصف/.test(s)) m += 30; if (/وربع/.test(s)) m += 15;
  const mm = s.match(/(\d+)\s*(دقيقة|دقائق|د)/); if (mm) m += Number(mm[1]);
  if (!h && !m) { const n = Number(s.match(/\d+(?:\.\d+)?/)?.[0] ?? 0); m += n; }
  return Math.round(h * 60 + m);
}
export function accStats(t: string, d: Data) {
  const mine = d.acc.filter((r) => r.person_id === t && !r.is_staff);
  return { days: mine.filter((r) => r.kind === "absence").reduce((s, r) => s + Math.max(1, r.days ?? 1), 0), minutes: mine.filter((r) => r.kind === "lateness").reduce((s, r) => s + durationMinutes(r.late_duration), 0), count: mine.filter((r) => r.kind === "absence" || r.kind === "lateness").length };
}
export function evidencePct(t: string, d: Data) { const it = evidenceItems(t, d); if (!it) return null; return it.reduce((s, x) => s + Math.min(1, x.count / 3), 0) / it.length; }

export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** الفترة من بدايتها وحتى تاريخ اليوم (لا تمتد إلى المستقبل). */
export function range(p: Period, ref = new Date()): { from: string; to: string; key: string } {
  const d = new Date(ref);
  if (p === "day") return { from: iso(d), to: iso(d), key: `d:${iso(d)}` };
  if (p === "week") { const s = new Date(d); s.setDate(d.getDate() - d.getDay()); const e = new Date(s); e.setDate(s.getDate() + 6); return { from: iso(s), to: iso(e > d ? d : e), key: `w:${iso(s)}` }; }
  const s = new Date(d.getFullYear(), d.getMonth(), 1); const e = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { from: iso(s), to: iso(e > d ? d : e), key: `m:${iso(s)}` };
}

export async function loadData(from: string, to: string) {
  const wkFrom = iso(new Date(new Date(from).getTime() - 6 * 864e5));
  const visFrom = iso(new Date(new Date(to).getTime() - 120 * 864e5));
  const [teachers, absences, lateness, assembly, visits, pd, subs, madrasati, work, recs, settings, plc, evidence, tpl, acc, pdProgs, plcYear, exchanges] = await Promise.all([
    supabase.from("teachers").select("id, full_name, user_id").order("full_name"),
    supabase.from("teacher_absences").select("teacher_id, excused, excuse_note").gte("absence_date", from).lte("absence_date", to),
    supabase.from("teacher_lateness").select("teacher_id, excused, minutes").gte("late_date", from).lte("late_date", to),
    supabase.from("morning_assembly").select("teacher_id, absent, inactive").gte("assembly_date", from).lte("assembly_date", to),
    supabase.from("class_visits").select("teacher_id, total, max_total, visit_date").gte("visit_date", visFrom).lte("visit_date", to),
    supabase.from("pd_responses").select("respondent_name").limit(2000),
    supabase.from("substitutions").select("substitute_teacher_id").gte("sub_date", from).lte("sub_date", to),
    supabase.from("madrasati_records").select("teacher_id, category, status").gte("week_start", wkFrom).lte("week_start", to),
    supabase.from("teacher_work_records").select("teacher_id, value, period_key").limit(5000),
    supabase.from("recognitions").select("teacher_id, rec_date, kind").order("rec_date", { ascending: false }),
    supabase.from("recognition_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("plc_meetings").select("leader_id, member_ids, completed_at").eq("status", "done").gte("completed_at", visFrom).lte("completed_at", to + "T23:59:59"),
    supabase.from("perf_evidence").select("user_id, category, item_no").eq("category", "teacher").limit(10000),
    supabase.from("perf_templates").select("items").eq("category", "teacher").maybeSingle(),
    supabase.from("accountability_records").select("person_id, is_staff, kind, days, late_duration").in("kind", ["absence", "lateness"]).gte("record_date", from).lte("record_date", to),
    supabase.from("pd_programs").select("teacher_id, duration, duration_unit").eq("year", Number(to.slice(0, 4))).limit(10000),
    supabase.from("plc_meetings").select("leader_id, member_ids, completed_at, meeting_date").eq("status", "done"),
    supabase.from("visit_exchanges").select("visitor_teacher_id, semester, academic_year").eq("semester", semesterFromDate(to)),
  ]);
  const rawItems = Array.isArray(tpl.data?.items) ? (tpl.data.items as unknown[]) : [];
  const evItems = rawItems.map((it, i) => { const o = it as Record<string, unknown> | null; return String(o && typeof o === "object" ? (o["no"] ?? o["id"] ?? i + 1) : i + 1); });
  const s = settings.data;
  return {
    teachers: teachers.data ?? [], absences: countedAbsences(absences.data ?? []), lateness: lateness.data ?? [], assembly: assembly.data ?? [],
    visits: visits.data ?? [], pdNames: new Set((pd.data ?? []).map((r) => r.respondent_name.trim())), subs: subs.data ?? [],
    madrasati: madrasati.data ?? [], work: work.data ?? [], recs: recs.data ?? [], plc: plc.data ?? [], evidence: evidence.data ?? [], evItems, acc: acc.data ?? [], pdProgs: pdProgs.data ?? [], exchanges: exchanges.data ?? [], plcYear: (plcYear.data ?? []).filter((m) => inYear(m, Number(to.slice(0, 4)))),
    settings: s ? { weights: (s.weights as Record<string, number>) ?? {}, disabled: (s.disabled as string[]) ?? [], threshold: s.threshold, cooldown_days: s.cooldown_days, discipline: { ...DEFAULT_DISCIPLINE, ...((s.discipline as Partial<Discipline>) ?? {}) } } : DEFAULT_SETTINGS,
  };
}

export type Result = { id: string; name: string; pct: number; plc: number; evidence: number | null; accDays: number; accMinutes: number; disc: ReturnType<typeof disciplineScore>; met: Indicator[]; reason: string; eligible: boolean; last: { rec_date: string; kind: string } | undefined; recent: boolean };

export function evaluate(d: Data): Result[] {
  const st = d.settings; const today = Date.now();
  const active = INDICATORS.filter((i) => !st.disabled.includes(i.key));
  return d.teachers.map((t) => {
    let sum = 0, wsum = 0, n = 0; const met: Indicator[] = [];
    for (const ind of active) {
      const sc = ind.score(t.id, t.full_name, d); if (sc === null) continue;
      const w = st.weights[ind.key] ?? ind.weight; if (w <= 0) continue;
      sum += sc * w; wsum += w; n++; if (sc >= 0.85) met.push(ind);
    }
    const pct = wsum ? Math.round((sum / wsum) * 100) : 0;
    const last = d.recs.find((r) => r.teacher_id === t.id);
    const recent = !!last && (today - new Date(last.rec_date).getTime()) / 864e5 < st.cooldown_days;
    const reason = met.length ? `حقق ${met.length} مؤشرات تميز: ${met.map((m) => m.badge).join("، ")} — بنسبة ${pct}٪` : "";
    const ev = evidencePct(t.id, d); const ac = accStats(t.id, d);
    return { id: t.id, name: t.full_name, pct, plc: plcPoints(t.id, d), evidence: ev === null ? null : Math.round(ev * 100), accDays: ac.days, accMinutes: ac.minutes, disc: disciplineScore(t.id, d), met, reason, eligible: n >= 3 && pct >= st.threshold && met.length >= 3, last, recent };
  }).sort((a, b) => b.pct - a.pct);
}

/** تنبيه استباقي: يعيد المستحقين هذا الأسبوع ممن لم يُكرّموا مؤخرًا ولم يُنبَّه عنهم، ويسجّلهم لمنع التكرار. */
export async function pendingAlerts(): Promise<Result[]> {
  const r = range("week");
  const d = await loadData(r.from, r.to);
  const list = evaluate(d).filter((x) => x.eligible && !x.recent);
  if (!list.length) return [];
  const { data: seen } = await supabase.from("recognition_alerts").select("teacher_id").eq("period_key", r.key);
  const seenSet = new Set((seen ?? []).map((s) => s.teacher_id));
  const fresh = list.filter((x) => !seenSet.has(x.id));
  if (fresh.length) await supabase.from("recognition_alerts").insert(fresh.map((x) => ({ teacher_id: x.id, period_key: r.key })));
  return fresh;
}
