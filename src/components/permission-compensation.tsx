import { useEffect, useMemo, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { CalendarCheck2, Printer, Repeat2, Undo2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { buildDebts, compensationLesson, COMPENSATION_DAYS, type CompDaySchedule, type CompPermission, type CompRecord, type Debt } from "@/lib/permission-compensation";
import { classLabel, schoolDay } from "@/lib/schedule-utils";

const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const hijri = (d: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long" }).format(new Date(`${d}T12:00:00`));
const hijriFull = (d: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${d}T12:00:00`));
const greg = (d: string) => new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { day: "numeric", month: "numeric", year: "numeric" }).format(new Date(`${d}T12:00:00`));
const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function PermissionCompensation({ records, isAdmin }: { records: CompPermission[]; isAdmin: boolean }) {
  const [comp, setComp] = useState<CompRecord[]>([]);
  const [filter, setFilter] = useState<"pending" | "repaid" | "all">("pending");
  const [msg, setMsg] = useState("");
  const [printing, setPrinting] = useState<Debt[] | null>(null);
  const [days, setDays] = useState<Record<number, CompDaySchedule>>({});
  useEffect(() => {
    let active = true;
    void Promise.all([0, 1, 2, 3, 4].map(async (day) => {
      const { data } = await supabase.rpc("permission_day_schedule" as never, { _day: day } as never);
      return [day, data as CompDaySchedule | null] as const;
    })).then((rows) => {
      const result: Record<number, CompDaySchedule> = {};
      for (const [day, data] of rows) if (data) result[day] = data;
      if (active) setDays(result);
    });
    return () => { active = false; };
  }, []);
  const load = () => supabase.from("permission_compensations").select("permission_id,period_index,repaid_date,repaid_period").then(({ data }) => setComp((data ?? []) as CompRecord[]));
  useEffect(() => { load(); }, [records]);
  const debts = useMemo(() => buildDebts(records, comp, todayIso()), [records, comp]);
  const shown = debts.filter((d) => filter === "all" || (filter === "repaid" ? d.state === "repaid" : d.state !== "repaid"));
  const open = debts.filter((d) => d.state !== "repaid").length;
  const scheduled = debts.filter((d) => d.state === "repaid");

  async function schedule(d: Debt, date: string, period: string) {
    if (!period) return setMsg("اختر حصة التعويض.");
    const { error } = await supabase.from("permission_compensations").insert({ permission_id: d.permissionId, period_index: d.index, repaid_date: date, repaid_period: Number(period) });
    setMsg(error ? "تعذّر حفظ يوم التعويض." : `حُدّد يوم تعويض ${d.debtor} ✓ — اطبع النموذج للتوقيع`); load();
  }
  async function undo(d: Debt) {
    if (!window.confirm("إلغاء يوم التعويض المحدد؟")) return;
    await supabase.from("permission_compensations").delete().eq("permission_id", d.permissionId).eq("period_index", d.index); load();
  }
  function print(list: Debt[]) { flushSync(() => setPrinting(list)); printPage(); setTimeout(() => setPrinting(null), 1500); }

  return <section className="space-y-3 rounded-lg border border-border bg-card p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3"><div className="ds-glyph h-10 w-10"><Repeat2 className="h-5 w-5" /></div><div><h2 className="font-display text-xl">تعويض الحصص</h2><p className="text-xs text-muted-foreground">تحدد يوم وحصة التعويض للزميل الذي غطّى، ثم تطبع النموذج للتوقيع · المهلة {ar(COMPENSATION_DAYS)} أيام</p></div></div>
      <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-gold/15 px-2.5 py-1 font-bold text-gold">بانتظار التحديد {ar(open)}</span><span className="rounded-full bg-primary/10 px-2.5 py-1 font-bold text-primary">محدد يومها {ar(scheduled.length)}</span>{scheduled.length > 0 && <Button size="sm" variant="outline" onClick={() => print(scheduled)}><Printer />طباعة الكل</Button>}</div>
    </div>
    <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm">{([["pending", "بانتظار التحديد"], ["repaid", "محدد يومها"], ["all", "الكل"]] as const).map(([k, l]) => <Button key={k} size="sm" className="flex-1" variant={filter === k ? "default" : "ghost"} onClick={() => setFilter(k)}>{l}</Button>)}</div>
    {msg && <p className="rounded-md bg-muted/50 p-2 text-sm">{msg}</p>}
    {!shown.length && <p className="rounded-md border border-dashed border-border bg-background/50 p-4 text-center text-sm text-muted-foreground">{debts.length ? "لا توجد حصص في هذا التصنيف." : "لا توجد حصص مستحقة التعويض حتى الآن — يظهر هنا كل حصة مؤمّنة فورًا بعد اعتماد استئذان «مع تأمين حصص»."}</p>}
    <div className="grid gap-2 md:grid-cols-2">{shown.map((d) => <DebtCard key={`${d.permissionId}:${d.index}`} d={d} days={days} isAdmin={isAdmin} onSchedule={schedule} onUndo={undo} onPrint={() => print([d])} />)}</div>
    {printing && typeof document !== "undefined" && createPortal(<CompPrint list={printing} days={days} />, document.body)}
  </section>;
}

function DebtCard({ d, days, isAdmin, onSchedule, onUndo, onPrint }: { d: Debt; days: Record<number, CompDaySchedule>; isAdmin: boolean; onSchedule: (d: Debt, date: string, period: string) => void; onUndo: (d: Debt) => void; onPrint: () => void }) {
  const [date, setDate] = useState(todayIso());
  const [period, setPeriod] = useState("");
  const lesson = repaymentLesson(d, days, d.repaid?.repaid_date ?? date, d.repaid?.repaid_period ?? Number(period));
  const badge = d.state === "repaid" ? ["محدد يومها", "bg-primary/10 text-primary"] : d.state === "late" ? [`تجاوزت المهلة ${ar(-d.daysLeft)} يوم`, "bg-destructive/10 text-destructive"] : [d.daysLeft === 0 ? "اليوم آخر موعد" : `متبقٍ ${ar(d.daysLeft)} يوم`, "bg-gold/15 text-gold"];
  return <article className="space-y-2 rounded-lg border border-border p-3 text-sm">
    <div className="flex items-start justify-between gap-2"><p><b>{d.debtor}</b> ← يعوّض <b className="text-primary">{d.creditor}</b></p><span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${badge[1]}`}>{badge[0]}</span></div>
    <p className="text-xs text-muted-foreground">الحصة المؤمّنة {ar(d.period.period)} · {classLabel(d.period.grade ?? "", d.period.section)}{d.period.subject ? ` · ${d.period.subject}` : ""} · يوم {hijri(d.date)}</p>
    {(period || d.repaid) && <p className="text-xs text-primary">صف التعويض: {lesson ? classLabel(lesson.grade, lesson.section) : "لا توجد حصة مطابقة في جدول الزميل"}{lesson?.subject ? ` · ${lesson.subject}` : ""}</p>}
    {d.repaid ? <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-primary/5 p-2 text-xs"><span className="flex items-center gap-1"><CalendarCheck2 className="h-4 w-4 text-primary" />يوم التعويض: {hijriFull(d.repaid.repaid_date)}{d.repaid.repaid_period ? ` · الحصة ${ar(d.repaid.repaid_period)}` : ""}</span><span className="flex gap-1"><Button size="sm" variant="outline" onClick={onPrint}><Printer />طباعة للتوقيع</Button>{isAdmin && <Button size="sm" variant="ghost" onClick={() => onUndo(d)}><Undo2 />إلغاء</Button>}</span></div>
      : isAdmin && <div className="flex flex-wrap items-center gap-2"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-xs" aria-label="يوم التعويض" /><select value={period} onChange={(e) => setPeriod(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-xs" aria-label="حصة التعويض"><option value="">حصة التعويض</option>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>الحصة {ar(n)}</option>)}</select><Button size="sm" onClick={() => onSchedule(d, date, period)}><CalendarCheck2 />اعتماد يوم التعويض</Button></div>}
  </article>;
}

function repaymentLesson(d: Debt, days: Record<number, CompDaySchedule>, date: string, period: number) {
  const day = schoolDay(date);
  return compensationLesson(d.creditor, period, day === null ? undefined : days[day]);
}

function CompPrint({ list, days }: { list: Debt[]; days: Record<number, CompDaySchedule> }) {
  return <section className="comp-print" dir="rtl">
    <style>{`.comp-print{display:none}@media print{@page{size:A4 portrait;margin:14mm}body>*:not(.comp-print){display:none!important}.comp-print{display:block!important;color:var(--print-ink);background:var(--print-paper);font-size:11pt}.comp-print table{width:100%;border-collapse:collapse;margin-top:6mm}.comp-print th,.comp-print td{border:1px solid var(--print-rule);padding:6px;text-align:center}.comp-print th{background:var(--royal-100)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.comp-print .sig{height:14mm;min-width:28mm}.comp-print .signatures{display:grid;grid-template-columns:1fr 1fr;gap:18mm;margin-top:18mm;text-align:center}}`}</style>
    <PrintHeader title="نموذج تعويض حصص الاستئذان" />
    <p style={{ marginTop: "4mm", lineHeight: 1.9 }}>بناءً على الاستئذان المعتمد وتأمين الحصص من الزملاء، حُدّد يوم التعويض لكل حصة على النحو الآتي، ويُوقّع المعلمان بالعلم والالتزام:</p>
    <table><thead><tr><th>م</th><th>المعلم المستأذن</th><th>يوم الاستئذان</th><th>الحصة والفصل</th><th>الزميل المؤمّن</th><th>يوم التعويض</th><th>حصة وصف التعويض</th><th>توقيع المستأذن</th><th>توقيع الزميل</th></tr></thead>
      <tbody>{list.map((d, i) => { const lesson = d.repaid ? repaymentLesson(d, days, d.repaid.repaid_date, d.repaid.repaid_period ?? 0) : undefined; return <tr key={i}><td>{ar(i + 1)}</td><td>{d.debtor}</td><td>{hijri(d.date)}<br /><small>{greg(d.date)}</small></td><td>{ar(d.period.period)} · {classLabel(d.period.grade ?? "", d.period.section)}</td><td>{d.creditor}</td><td>{d.repaid ? <>{hijriFull(d.repaid.repaid_date)}<br /><small>{greg(d.repaid.repaid_date)}</small></> : "—"}</td><td>{d.repaid?.repaid_period ? ar(d.repaid.repaid_period) : "—"}<br />{lesson ? classLabel(lesson.grade, lesson.section) : "لا توجد حصة مطابقة"}</td><td className="sig" /><td className="sig" /></tr>; })}</tbody></table>
    <div className="signatures"><div>المعلم المستأذن<br /><br />التوقيع: …………………………</div><div>مدير المدرسة<br /><br />التوقيع: …………………………</div></div>
  </section>;
}
