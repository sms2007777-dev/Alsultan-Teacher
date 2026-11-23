import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Radio, Clock, Repeat2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSchoolDayOff } from "@/hooks/use-school-day-off";
import { classLabel, compareClasses } from "@/lib/schedule-utils";

type Period = { period_no: number; label: string; start_time: string; end_time: string; season: string };
type Row = { id: string; teacher: string; cls: string; subject: string; sub?: string };
type Shift = { active_season: string; summer_from: string | null; winter_from: string | null };

const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const ORD = ["", "الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة"];
const seasonFor = (s: Shift, d: string) => {
  if (!s.summer_from || !s.winter_from) return s.active_season;
  if (s.summer_from < s.winter_from) return d >= s.summer_from && d < s.winter_from ? "summer" : "winter";
  return d >= s.winter_from && d < s.summer_from ? "winter" : "summer";
};

export function LivePeriods({ mine = false, staffView = false }: { mine?: boolean; staffView?: boolean }) {
  const [now, setNow] = useState(() => new Date());
  const [periods, setPeriods] = useState<Period[]>([]);
  const [season, setSeason] = useState("winter");
  const [sched, setSched] = useState<{ id: string; teacher_id: string; period: number; subject: string; grade: string; section: string }[]>([]);
  const [subs, setSubs] = useState<{ period: number; grade: string; section: string; absent_teacher_id: string; substitute_teacher_id: string | null; substitute_staff_id: string | null }[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<number | null>(null);
  const day = now.getDay();
  const dateKey = iso(now);
  const offLabel = useSchoolDayOff(dateKey);

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);

  useEffect(() => {
    let off = false;
    (async () => {
      const [p, s, ts, sb, te, st, staffSchool] = await Promise.all([
        supabase.from("school_periods").select("period_no,label,start_time,end_time,season").order("period_no"),
        supabase.from("attendance_settings").select("active_season,summer_from,winter_from").maybeSingle(),
        day <= 4 ? supabase.from("teacher_schedule").select("id,teacher_id,period,subject,grade,section").eq("day", day) : Promise.resolve({ data: [] }),
        supabase.from("substitutions").select("period,grade,section,absent_teacher_id,substitute_teacher_id,substitute_staff_id").eq("sub_date", dateKey),
        supabase.from("teachers").select("id,full_name"),
        supabase.from("staff").select("id,full_name"),
        staffView ? supabase.rpc("staff_school_schedule", { _day: day, _date: dateKey }) : Promise.resolve({ data: null }),
      ]);
      if (off) return;
      setPeriods((p.data ?? []) as Period[]);
      if (s.data) setSeason(seasonFor(s.data as Shift, dateKey));
      const staffData = staffSchool.data as { schedule?: Array<{ id: string; teacher_id: string; teacher: string; period: number; subject: string; grade: string; section: string }>; substitutions?: Array<{ period: number; grade: string; section: string; absent_teacher_id: string; absent_teacher: string; substitute_teacher_id: string | null; substitute_staff_id: string | null; substitute: string | null }> } | null;
      setSched((staffView ? staffData?.schedule ?? [] : ((ts as any).data ?? [])) as any);
      setSubs((staffView ? staffData?.substitutions ?? [] : sb.data ?? []) as any);
      const directory = [...(te.data ?? []), ...(st.data ?? [])].map((x) => [x.id, x.full_name] as [string, string]);
      staffData?.schedule?.forEach((x) => directory.push([x.teacher_id, x.teacher]));
      staffData?.substitutions?.forEach((x) => {
        directory.push([x.absent_teacher_id, x.absent_teacher]);
        if (x.substitute_teacher_id && x.substitute) directory.push([x.substitute_teacher_id, x.substitute]);
        if (x.substitute_staff_id && x.substitute) directory.push([x.substitute_staff_id, x.substitute]);
      });
      setNames(new Map(directory));
      setLoading(false);
    })();
    return () => { off = true; };
  }, [day, dateKey, staffView]);

  const list = useMemo(() => {
    const raw = periods.filter((p) => p.season === season);
    const src = raw.length ? raw : periods;
    const sorted = [...src].sort((a, b) => a.period_no - b.period_no);
    // تصحيح الأوقات الخاطئة: إن كانت البداية بعد النهاية تُعتمد نهاية الحصة السابقة
    return sorted.map((p, i) => (mins(p.start_time) > mins(p.end_time) && i > 0 ? { ...p, start_time: sorted[i - 1]!.end_time } : p));
  }, [periods, season]);
  const cur = now.getHours() * 60 + now.getMinutes();
  const state = useMemo(() => {
    if (day > 4 || offLabel) return { kind: "off" as const };
    if (!list.length) return { kind: "none" as const };
    const live = list.find((p) => cur >= mins(p.start_time) && cur < mins(p.end_time));
    if (live) return { kind: "live" as const, p: live };
    const next = list.find((p) => cur < mins(p.start_time));
    if (next) return { kind: "next" as const, p: next };
    return { kind: "done" as const };
  }, [list, cur, day, offLabel]);

  const autoP = state.kind === "live" || state.kind === "next" ? state.p : null;
  const pickedP = picked != null ? list.find((x) => x.period_no === picked) ?? null : null;
  const p = pickedP ?? autoP;
  const viewing = !!pickedP && pickedP.period_no !== autoP?.period_no;
  const rows: Row[] = useMemo(() => {
    if (!p) return [];
    if (mine) {
      const own = sched.filter((r) => r.period === p.period_no).map((r) => ({ id: r.id, teacher: "حصتك", cls: classLabel(r.grade, r.section), subject: r.subject }));
      const waits = subs.filter((x) => x.period === p.period_no).map((x, i) => ({ id: `w${i}`, teacher: "حصة انتظار", cls: classLabel(x.grade, x.section), subject: "انتظار", sub: "أنت" }));
      return [...own, ...waits];
    }
    return sched.filter((r) => r.period === p.period_no).map((r) => {
      const s = subs.find((x) => x.period === r.period && x.absent_teacher_id === r.teacher_id && (x.substitute_teacher_id || x.substitute_staff_id));
      const subName = s ? names.get((s.substitute_teacher_id || s.substitute_staff_id)!) : undefined;
      return { id: r.id, teacher: names.get(r.teacher_id) ?? "—", cls: classLabel(r.grade, r.section), subject: r.subject, sub: subName, _g: r.grade, _s: r.section } as Row & { _g: string; _s: string };
    }).sort((a: any, b: any) => compareClasses({ grade: a._g, section: a._s }, { grade: b._g, section: b._s }));
  }, [p, sched, subs, names, mine]);

  const progress = p && state.kind === "live" ? Math.min(100, ((cur - mins(p.start_time)) / Math.max(1, mins(p.end_time) - mins(p.start_time))) * 100) : 0;
  const remaining = p ? (state.kind === "live" ? mins(p.end_time) - cur : mins(p.start_time) - cur) : 0;
  const subCount = rows.filter((r) => r.sub).length;
  const alerted = useRef("");
  useEffect(() => {
    if (!mine || !autoP || !rows.length || picked != null) return;
    const left = state.kind === "next" ? mins(autoP.start_time) - cur : state.kind === "live" ? 0 : 99;
    const key = `${dateKey}-${autoP.period_no}`;
    if (left <= 5 && alerted.current !== key) {
      alerted.current = key;
      const txt = `${state.kind === "live" ? "حصتك الآن" : `حصتك تبدأ بعد ${ar(left)} دقيقة`}: الحصة ${ORD[autoP.period_no] ?? ar(autoP.period_no)} — ${rows.map((r) => `${r.subject} ${r.cls}`).join("، ")}`;
      toast.info("تنبيه الحصة 🔔", { description: txt, duration: 15000 });
      try { if ("Notification" in window && Notification.permission === "granted") new Notification("تنبيه الحصة", { body: txt }); } catch { /* ignore */ }
    }
  }, [mine, autoP, rows, state.kind, cur, dateKey, picked]);
  useEffect(() => { if (mine && "Notification" in window && Notification.permission === "default") void Notification.requestPermission().catch(() => undefined); }, [mine]);

  return (
    <section className="ds-card-hero ds-card-hero-sky ds-rise mt-4 flex-col items-stretch gap-5" style={{ animationDelay: "100ms" }} aria-live="polite">
      <div className="flex flex-wrap items-center gap-4">
        <div className="ds-glyph-sky"><Radio className="h-8 w-8" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="sky-dot" aria-hidden="true" />
            <span className="text-[11px] font-bold tracking-widest text-sky-accent">{state.kind === "live" ? "بث مباشر" : state.kind === "next" ? "استعداد" : "متابعة"}</span>
          </div>
          <h2 className="mt-1.5 font-display text-2xl sm:text-3xl">{mine ? "حصصي اليوم" : "متابعة الحصص"}</h2>
          <p className="mt-1 text-sm text-sky-muted">
            {state.kind === "live" && <>الحصة {ORD[p!.period_no] ?? ar(p!.period_no)} الآن · {ar(rows.length)} فصلًا{subCount ? ` · ${ar(subCount)} انتظار` : ""}</>}
            {state.kind === "next" && <>تبدأ الحصة {ORD[p!.period_no] ?? ar(p!.period_no)} بعد {ar(remaining)} دقيقة</>}
            {state.kind === "done" && "انتهى اليوم الدراسي — شكرًا لجهودكم"}
            {state.kind === "off" && `إجازة اليوم: ${offLabel ?? "عطلة نهاية الأسبوع"}`}
            {state.kind === "none" && "لم تُحدَّد أوقات الحصص في المنصة بعد"}
          </p>
        </div>
        {p && (
          <div className="flex items-center gap-3">
            <div className="sky-chip text-center">
              <div className="font-display text-3xl leading-none">{ar(p.period_no)}</div>
              <div className="mt-1 text-[10px]">الحصة</div>
            </div>
            <div className="sky-chip text-center" dir="ltr">
              <div className="flex items-center justify-center gap-1 text-sm font-bold"><Clock className="h-3.5 w-3.5" />{p.start_time.slice(0, 5)} – {p.end_time.slice(0, 5)}</div>
              <div className="mt-1 text-[10px]" dir="rtl">{viewing ? "عرض يدوي" : state.kind === "live" ? `متبقٍ ${ar(remaining)} د` : "قادمة"}</div>
            </div>
          </div>
        )}
      </div>

      {state.kind === "live" && !viewing && <div className="sky-track"><div className="sky-fill" style={{ width: `${progress}%` }} /></div>}

      {list.length > 0 && day <= 4 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <span className="ml-1 shrink-0 text-[11px] text-sky-muted">اضغط رقم الحصة للعرض:</span>
          {list.map((x) => {
            const done = cur >= mins(x.end_time);
            const on = p?.period_no === x.period_no;
            return <button type="button" key={x.period_no} onClick={() => setPicked(x.period_no === autoP?.period_no ? null : x.period_no)} className={`sky-step cursor-pointer ${on ? "is-on" : done ? "is-done" : ""}`} aria-label={`عرض الحصة ${x.period_no}`}>{ar(x.period_no)}</button>;
          })}
          {viewing && <button type="button" onClick={() => setPicked(null)} className="mr-2 shrink-0 rounded-lg border border-sky-accent/40 px-2 py-1 text-[11px] font-bold text-sky-accent">العودة للمباشر</button>}
        </div>
      )}

      {p && (loading ? <p className="text-sm text-sky-muted">جارٍ التحميل…</p> : rows.length ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r, i) => (
            <div key={r.id} className={`sky-tile ds-rise ${r.sub ? "is-sub" : ""}`} style={{ animationDelay: `${i * 25}ms` }}>
              <div className="sky-class">{r.cls}</div>
              <div className="min-w-0 flex-1">
                {r.sub ? (
                  <>
                    <p className="truncate text-sm font-bold">{r.sub}</p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-sky-muted"><Repeat2 className="h-3 w-3 text-gold" />انتظار بدل {r.teacher}</p>
                  </>
                ) : (
                  <>
                    <p className="truncate text-sm font-bold">{r.teacher}</p>
                    <p className="mt-0.5 truncate text-[11px] text-sky-muted">{r.subject}</p>
                  </>
                )}
              </div>
              {r.sub && <span className="sky-badge">انتظار</span>}
            </div>
          ))}
        </div>
      ) : <p className="text-sm text-sky-muted">لا توجد حصص مسجلة في الجدول لهذه الحصة.</p>)}
    </section>
  );
}
