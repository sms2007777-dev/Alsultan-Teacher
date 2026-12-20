import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { BellRing } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toArabicDigits } from "@/lib/grade-order";
import { readWeekly, weeklyNextState, type WeeklyState } from "@/lib/eval-weekly";

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const n = (v: number) => toArabicDigits(v);

/** إعداد التذكير الأسبوعي وملخص المدير؛ يظهر للمدير في «الأدوار والمسؤوليات». */
export function EvalWeeklyReminder({ openReq }: { openReq: (id: string) => void }) {
  const [state, setState] = useState<WeeklyState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("eval_weekly_summary");
    const next = error ? null : readWeekly(data);
    if (next) { setState(next); setFailed(false); } else setFailed(true);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const toggle = async () => {
    if (!state || busy) return;
    const enabled = !state.enabled;
    setBusy(true);
    const { data, error } = await supabase.from("eval_settings").update({ weekly_reminder: enabled, updated_at: new Date().toISOString() }).eq("id", true).select("weekly_reminder");
    setBusy(false);
    if (error || !data?.length) { toast.error("تعذر حفظ إعداد التذكير الأسبوعي"); return; }
    setState({ ...state, enabled });
    toast.success(enabled ? "شُغّل التذكير الأسبوعي" : "أُوقف التذكير الأسبوعي");
  };

  if (failed && !state) return <section aria-label="التذكير الأسبوعي" className="mb-4 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">تعذر تحميل إعداد التذكير الأسبوعي. <button className="font-bold text-primary" onClick={() => void load()}>إعادة المحاولة</button></section>;
  if (!state) return <section aria-label="التذكير الأسبوعي" className="mb-4 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">جارٍ تحميل التذكير الأسبوعي…</section>;

  const s = state.summary;
  const next = weeklyNextState(state);
  const nextText = next === "off" ? "التذكير متوقف؛ لن يُرسل شيء حتى تشغّله."
    : next === "holiday" ? `لن يُرسل ${day(state.next_run)} لأنه ضمن «${state.next_off}» في التقويم المدرسي.`
    : `الإرسال القادم: ${day(state.next_run)} الساعة ٧ صباحًا — ${n(state.recipients)} موظف لديهم ما يستدعي التذكير الآن.`;
  const done: [string, number][] = [["ملفات مرفوعة", s.done.files], ["متطلبات غُطّيت لأول مرة", s.done.covered], ["أُرسل للمراجعة", s.done.submitted], ["اعتُمد", s.done.approved], ["أُعيد للاستكمال", s.done.returned]];

  return (
    <section aria-label="التذكير الأسبوعي" className="mb-4 rounded-xl border border-border bg-card p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold/15"><BellRing className="h-5 w-5 text-primary" /></div>
          <div className="min-w-0">
            <h3 className="font-bold">التذكير الأسبوعي</h3>
            <p className="text-xs leading-6 text-muted-foreground">كل يوم أحد صباحًا يصل إشعار داخل المنصة لكل موظف لديه متطلبات بلا شواهد أو قريبة الموعد أو متأخرة، ويصل المدير ملخص الأسبوع. لا يُرسل في إجازات التقويم المدرسي.</p>
          </div>
        </div>
        <button type="button" role="switch" aria-checked={state.enabled} aria-label="تشغيل التذكير الأسبوعي" disabled={busy} onClick={toggle}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${state.enabled ? "bg-primary" : "bg-muted-foreground/40"}`}>
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-background shadow transition-all ${state.enabled ? "start-6" : "start-1"}`} />
        </button>
      </div>
      <p data-testid="weekly-next" className={`mt-3 rounded-lg px-3 py-2 text-xs font-bold ${next === "scheduled" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{nextText}</p>
      {state.last_sent && <p className="mt-1 text-xs text-muted-foreground">آخر إرسال: {new Date(state.last_sent).toLocaleString("ar-SA-u-ca-gregory-nu-latn", { dateStyle: "full", timeStyle: "short" })}</p>}

      <div className="mt-4 border-t border-border pt-3">
        <h4 className="font-bold">ملخص الأسبوع</h4>
        <p className="mb-3 text-xs text-muted-foreground">من {day(s.from)} إلى {day(s.to)}</p>
        <h5 className="mb-2 text-sm font-bold">ما أُنجز خلال الأسبوع</h5>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {done.map(([label, value]) => <div key={label} className="rounded-lg border border-border bg-background p-2 text-center"><div data-testid={`weekly-done-${label}`} className="font-display text-xl font-extrabold text-primary">{n(value)}</div><div className="text-[11px] text-muted-foreground">{label}</div></div>)}
        </div>
        <div className="mt-3 space-y-2">
          <details className="rounded-lg border border-border bg-background p-3">
            <summary className="cursor-pointer text-sm font-bold">من لم يرفع <span data-testid="weekly-no-upload" className="text-destructive">({n(s.no_upload.length)})</span></summary>
            {s.no_upload.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">كل المتطلبات المسندة لها شواهد.</p> :
              <ul className="mt-2 space-y-1 text-xs">{s.no_upload.map((p) => <li key={p.user_id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><span className="min-w-0 break-words">{p.name}</span><span className="shrink-0 text-muted-foreground">{n(p.uncovered)} بلا شواهد من {n(p.assigned)}</span></li>)}</ul>}
          </details>
          <details className="rounded-lg border border-border bg-background p-3">
            <summary className="cursor-pointer text-sm font-bold">ما ينتظر الاعتماد <span data-testid="weekly-pending" className="text-primary">({n(s.pending.length)})</span></summary>
            {s.pending.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">لا شيء بانتظار الاعتماد.</p> :
              <ul className="mt-2 space-y-1 text-xs">{s.pending.map((r) => <li key={r.id}><button className="text-start text-primary underline-offset-2 hover:underline" onClick={() => openReq(r.id)}>{r.title}</button></li>)}</ul>}
          </details>
          <details className="rounded-lg border border-border bg-background p-3">
            <summary className="cursor-pointer text-sm font-bold">المتأخر <span data-testid="weekly-overdue" className="text-destructive">({n(s.overdue.length)})</span></summary>
            {s.overdue.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">لا توجد متطلبات متأخرة.</p> :
              <ul className="mt-2 space-y-1 text-xs">{s.overdue.map((r) => <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><button className="min-w-0 text-start text-primary underline-offset-2 hover:underline" onClick={() => openReq(r.id)}>{r.title}</button>{r.due_date && <span className="shrink-0 text-muted-foreground">{r.due_date}</span>}</li>)}</ul>}
          </details>
        </div>
      </div>
    </section>
  );
}
