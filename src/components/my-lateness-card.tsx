import { useEffect, useState } from "react";
import { CalendarClock, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ar } from "@/lib/schedule-utils";
import { LATENESS_STAGES, reachedLatenessStage } from "@/lib/lateness-followup";

type LateRow = { late_date: string; minutes: number; kind: string; excused: boolean };
const KIND: Record<string, string> = { morning: "تأخر صباحي", early_leave: "خروج قبل نهاية الدوام", late_entry: "تأخر عن دخول الحصة", early_exit: "خروج قبل نهاية الحصة", missed_standby: "عدم حضور الانتظار", missed_duty: "عدم تفعيل المناوبة" };
const hij = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" });

/** بطاقة تأخيرات المعلم نفسه فقط — تقرأ سجلاته هو عبر teacher_id المرتبط بحسابه. */
export function MyLatenessCard({ uid }: { uid: string }) {
  const [rows, setRows] = useState<LateRow[] | null | undefined>(undefined);
  const [completedStage, setCompletedStage] = useState(0);
  useEffect(() => {
    let active = true;
    void (async () => {
      const { data: teacher, error: tErr } = await supabase.from("teachers").select("id").eq("user_id", uid).maybeSingle();
      if (!active) return;
      if (tErr || !teacher) { if (tErr) console.error("my lateness: teacher lookup failed", tErr.code, tErr.message); setRows(null); return; }
      const { data: cal } = await supabase.from("school_calendar").select("first_week_start,total_weeks").eq("academic_year", 1448).maybeSingle();
      let q = supabase.from("teacher_lateness").select("late_date,minutes,kind,excused").eq("teacher_id", teacher.id).order("late_date", { ascending: false }).limit(500);
      if (cal?.first_week_start) {
        const from = cal.first_week_start;
        const end = new Date(from + "T12:00:00"); end.setDate(end.getDate() + (cal.total_weeks || 40) * 7);
        q = q.gte("late_date", from).lte("late_date", end.toISOString().slice(0, 10));
      }
      const [{ data, error }, act] = await Promise.all([
        q,
        supabase.from("teacher_lateness_actions").select("stage").eq("teacher_id", teacher.id).eq("academic_year", 1448).order("stage", { ascending: false }).limit(1),
      ]);
      if (!active) return;
      if (error) { console.error("my lateness load failed", error.code, error.message); setRows(null); return; }
      if (!act.error && act.data?.[0]) setCompletedStage(act.data[0].stage);
      setRows((data ?? []) as LateRow[]);
    })();
    return () => { active = false; };
  }, [uid]);

  if (rows === undefined || rows === null) return null;
  const unexcused = rows.filter((r) => !r.excused);
  const minutes = unexcused.reduce((m, r) => m + (r.minutes || 0), 0);
  const days = new Set(unexcused.map((r) => r.late_date)).size;
  const stage = reachedLatenessStage(minutes);
  const next = LATENESS_STAGES.find((s) => s > minutes);
  const pct = next ? Math.min(100, Math.round(minutes / next * 100)) : 100;

  return (
    <section className="ds-card mt-6 rounded-2xl border border-tech/40 bg-card p-5" aria-label="تأخيراتي">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-tech/15 text-tech"><CalendarClock className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-extrabold">تأخيراتي</h2>
          <p className="text-xs text-muted-foreground">بياناتك أنت فقط · العام الدراسي {ar(1448)}هـ</p>
        </div>
        {minutes === 0
          ? <span className="inline-flex items-center gap-1.5 rounded-full bg-tech/15 px-3 py-1 text-xs font-bold text-tech"><CheckCircle2 className="size-4" aria-hidden="true" />لا توجد تأخيرات مسجلة</span>
          : <span className="rounded-full bg-gold/15 px-3 py-1 text-xs font-bold text-gold">{ar(minutes)} دقيقة · {ar(days)} {days === 1 ? "يوم" : "أيام"}</span>}
      </div>
      {minutes > 0 && (
        <>
          <div className="mt-4">
            <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
              <span>{stage ? <>بلغت مرحلة <b className="text-primary">{ar(stage)} دقيقة</b>{completedStage >= stage ? " وتم تنفيذ إجرائها" : ""}</> : <>لم تبلغ أول مرحلة متابعة ({ar(LATENESS_STAGES[0])} دقيقة)</>}</span>
              {next && <span>المرحلة التالية عند {ar(next)} دقيقة · باقي {ar(next - minutes)} دقيقة</span>}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="التقدم نحو مرحلة المتابعة التالية">
              <div className="h-full rounded-full bg-gradient-to-l from-tech to-gold transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <ul className="mt-4 space-y-1.5 text-sm">
            {unexcused.slice(0, 3).map((r, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2">
                <span>{KIND[r.kind] ?? r.kind}</span>
                <span className="text-muted-foreground">{hij(r.late_date)} · {ar(r.minutes)} دقيقة</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
