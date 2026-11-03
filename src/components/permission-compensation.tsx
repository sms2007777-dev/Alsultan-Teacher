import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Repeat2, Undo2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { buildDebts, COMPENSATION_DAYS, type CompPermission, type CompRecord, type Debt } from "@/lib/permission-compensation";
import { classLabel } from "@/lib/schedule-utils";

const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const hijri = (d: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long" }).format(new Date(`${d}T12:00:00`));
const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function PermissionCompensation({ records, isAdmin }: { records: CompPermission[]; isAdmin: boolean }) {
  const [comp, setComp] = useState<CompRecord[]>([]);
  const [filter, setFilter] = useState<"pending" | "repaid" | "all">("pending");
  const [msg, setMsg] = useState("");
  const load = () => supabase.from("permission_compensations").select("permission_id,period_index,repaid_date,repaid_period").then(({ data }) => setComp((data ?? []) as CompRecord[]));
  useEffect(() => { load(); }, [records]);
  const debts = useMemo(() => buildDebts(records, comp, todayIso()), [records, comp]);
  const shown = debts.filter((d) => filter === "all" || (filter === "repaid" ? d.state === "repaid" : d.state !== "repaid"));
  if (!debts.length) return null;
  const open = debts.filter((d) => d.state !== "repaid").length;
  const late = debts.filter((d) => d.state === "late").length;

  async function repay(d: Debt, date: string, period: string) {
    const { error } = await supabase.from("permission_compensations").insert({ permission_id: d.permissionId, period_index: d.index, repaid_date: date, repaid_period: period ? Number(period) : null });
    setMsg(error ? "تعذّر تسجيل السداد." : `سُجّل تعويض ${d.debtor} لزميله ${d.creditor} ✓`); load();
  }
  async function undo(d: Debt) {
    if (!window.confirm("إلغاء تسجيل السداد؟")) return;
    await supabase.from("permission_compensations").delete().eq("permission_id", d.permissionId).eq("period_index", d.index); load();
  }

  return <section className="space-y-3 rounded-lg border border-border bg-card p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3"><div className="ds-glyph h-10 w-10"><Repeat2 className="h-5 w-5" /></div><div><h2 className="font-display text-xl">تعويض الحصص</h2><p className="text-xs text-muted-foreground">يرد المستأذن كل حصة للزميل الذي غطّاها خلال {ar(COMPENSATION_DAYS)} أيام · لا علاقة لها بميزان الانتظار</p></div></div>
      <div className="flex gap-2 text-xs"><span className="rounded-full bg-gold/15 px-2.5 py-1 font-bold text-gold">مستحقة {ar(open)}</span>{late > 0 && <span className="rounded-full bg-destructive/10 px-2.5 py-1 font-bold text-destructive">متأخرة {ar(late)}</span>}</div>
    </div>
    <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm">{([["pending", "المستحقة"], ["repaid", "المسدّدة"], ["all", "الكل"]] as const).map(([k, l]) => <Button key={k} size="sm" className="flex-1" variant={filter === k ? "default" : "ghost"} onClick={() => setFilter(k)}>{l}</Button>)}</div>
    {msg && <p className="rounded-md bg-muted/50 p-2 text-sm">{msg}</p>}
    {!shown.length && <p className="p-4 text-center text-sm text-muted-foreground">لا توجد حصص في هذا التصنيف.</p>}
    <div className="grid gap-2 md:grid-cols-2">{shown.map((d) => <DebtCard key={`${d.permissionId}:${d.index}`} d={d} isAdmin={isAdmin} onRepay={repay} onUndo={undo} />)}</div>
  </section>;
}

function DebtCard({ d, isAdmin, onRepay, onUndo }: { d: Debt; isAdmin: boolean; onRepay: (d: Debt, date: string, period: string) => void; onUndo: (d: Debt) => void }) {
  const [date, setDate] = useState(todayIso());
  const [period, setPeriod] = useState("");
  const badge = d.state === "repaid" ? ["مسدّدة", "bg-primary/10 text-primary"] : d.state === "late" ? [`متأخرة ${ar(-d.daysLeft)} يوم`, "bg-destructive/10 text-destructive"] : [d.daysLeft === 0 ? "اليوم آخر موعد" : `متبقٍ ${ar(d.daysLeft)} يوم`, "bg-gold/15 text-gold"];
  return <article className="space-y-2 rounded-lg border border-border p-3 text-sm">
    <div className="flex items-start justify-between gap-2"><p><b>{d.debtor}</b> ← يردّها لـ <b className="text-primary">{d.creditor}</b></p><span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${badge[1]}`}>{badge[0]}</span></div>
    <p className="text-xs text-muted-foreground">الحصة {ar(d.period.period)} · {classLabel(d.period.grade ?? "", d.period.section)}{d.period.subject ? ` · ${d.period.subject}` : ""} · يوم {hijri(d.date)} · آخر موعد {hijri(d.due)}</p>
    {d.repaid ? <div className="flex items-center justify-between gap-2 rounded-md bg-primary/5 p-2 text-xs"><span className="flex items-center gap-1"><CheckCircle2 className="h-4 w-4 text-primary" />رُدّت يوم {hijri(d.repaid.repaid_date)}{d.repaid.repaid_period ? ` · الحصة ${ar(d.repaid.repaid_period)}` : ""}</span>{isAdmin && <Button size="sm" variant="ghost" onClick={() => onUndo(d)}><Undo2 />إلغاء</Button>}</div>
      : isAdmin && <div className="flex flex-wrap items-center gap-2"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-xs" aria-label="يوم السداد" /><select value={period} onChange={(e) => setPeriod(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-xs" aria-label="الحصة"><option value="">الحصة</option>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>الحصة {ar(n)}</option>)}</select><Button size="sm" onClick={() => onRepay(d, date, period)}><CheckCircle2 />تسجيل السداد</Button></div>}
  </article>;
}
