import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Loader2, Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { printPageWithOptions } from "@/lib/print";
import { toast } from "sonner";
import { EMERGENCY_LEAVE_DAYS, emergencySummary, isEmergency, type AbsenceRow } from "@/lib/emergency-leave";

export const Route = createFileRoute("/_authenticated/discipline_/emergency-leave")({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: "/discipline" }); },
  head: () => ({ meta: [{ title: "رصيد الإجازات الاضطرارية | منصة السلطان المدرسية" }, { name: "description", content: "حاسبة رصيد الإجازة الاضطرارية ٥ أيام للعام الميلادي وتقرير لكل منسوب." }] }),
  component: EmergencyLeavePage,
});

type Person = { id: string; full_name: string; kind: "معلم" | "إداري" };
const fmt = (d: string) => { const x = new Date(`${d}T12:00:00`); return `${x.toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" })} — ${d}`; };
const dayName = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("ar-SA", { weekday: "long" });

function EmergencyLeavePage() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [people, setPeople] = useState<Person[]>([]);
  const [rows, setRows] = useState<AbsenceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string>("");

  useEffect(() => {
    let live = true; setLoading(true);
    void (async () => {
      const from = `${year}-01-01`, to = `${year}-12-31`;
      const [t, s, ta, sa] = await Promise.all([
        supabase.from("teachers").select("id,full_name"),
        supabase.from("staff").select("id,full_name").eq("is_active", true),
        supabase.from("teacher_absences").select("teacher_id,absence_date,excused,excuse_note,leave_uploaded").gte("absence_date", from).lte("absence_date", to),
        supabase.from("staff_absences").select("teacher_id,absence_date,excused,excuse_note,leave_uploaded").gte("absence_date", from).lte("absence_date", to),
      ]);
      if (!live) return;
      setPeople([...(t.data ?? []).map(p => ({ ...p, kind: "معلم" as const })), ...(s.data ?? []).map(p => ({ ...p, kind: "إداري" as const }))].sort((a, b) => a.full_name.localeCompare(b.full_name, "ar")));
      setRows([...(ta.data ?? []), ...(sa.data ?? [])] as AbsenceRow[]);
      setLoading(false);
    })();
    return () => { live = false; };
  }, [year]);

  const list = useMemo(() => people.map(p => ({ p, s: emergencySummary(rows.filter(r => r.teacher_id === p.id), year) })), [people, rows, year]);
  const shown = list.filter(x => x.s.used || x.s.notUploaded.length || x.p.id === selected);
  const current = list.find(x => x.p.id === selected);

  return <main dir="rtl" className="min-h-screen bg-background p-4 sm:p-8">
    <div className="mx-auto max-w-5xl print:hidden">
      <div className="mb-6 flex items-center gap-3">
        <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
        <div><h1 className="font-display text-2xl">رصيد الإجازات الاضطرارية</h1><p className="text-sm text-muted-foreground">{EMERGENCY_LEAVE_DAYS} أيام لكل عام ميلادي، تُحسب من متابعة الغياب (الاضطرارية المرفوعة فقط)</p></div>
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm">العام الميلادي<select value={year} onChange={e => setYear(Number(e.target.value))} className="mt-1 block rounded-lg border border-border bg-background p-2">{[0, 1, 2].map(k => new Date().getFullYear() - k).map(y => <option key={y} value={y}>{y}م</option>)}</select></label>
        <label className="min-w-0 flex-1 text-sm">المنسوب<select value={selected} onChange={e => setSelected(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background p-2"><option value="">اختر لعرض التقرير وطباعته</option>{people.map(p => <option key={p.id} value={p.id}>{p.full_name} — {p.kind}</option>)}</select></label>
        <Button disabled={!current} onClick={() => { const source = document.querySelector<HTMLElement>('.print-doc'); if (source) void printPageWithOptions({ separateWindow: true, source, printCss: '@page{size:A4 portrait;margin:12mm}.print-doc{display:block!important;max-width:none!important;margin:0!important;border:0!important;padding:0!important}' }).catch(error => toast.error(error instanceof Error ? error.message : 'تعذرت الطباعة')); }}><Printer />طباعة التقرير</Button>
      </div>
      {loading ? <div className="grid h-40 place-items-center"><Loader2 className="h-5 w-5 animate-spin" /></div> :
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm"><thead className="bg-muted/50"><tr><th className="p-2 text-right">الاسم</th><th className="p-2">المعتمد</th><th className="p-2">المتبقي</th><th className="p-2">غياب لم يُرفع</th><th className="p-2">الحالة</th></tr></thead>
            <tbody>{shown.length ? shown.map(({ p, s }) => <tr key={p.id} onClick={() => setSelected(p.id)} className={`cursor-pointer border-t border-border ${selected === p.id ? "bg-primary/10" : ""}`}>
              <td className="p-2">{p.full_name} <span className="text-xs text-muted-foreground">{p.kind}</span></td><td className="p-2 text-center">{s.used}</td><td className="p-2 text-center font-bold">{s.remaining}</td><td className="p-2 text-center">{s.notUploaded.length}</td>
              <td className="p-2 text-center">{s.exhausted ? <span className="rounded bg-destructive/15 px-2 py-0.5 font-bold text-destructive">انتهى الرصيد</span> : <span className="text-muted-foreground">متاح</span>}</td></tr>) :
              <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">لا توجد إجازات اضطرارية أو غياب غير مرفوع في هذا العام</td></tr>}</tbody></table>
        </div>}
    </div>
    {current && <section className="print-doc mx-auto mt-6 max-w-3xl rounded-xl border border-border bg-print-paper p-6 text-[11pt] print:m-0 print:max-w-none print:border-0 print:p-0">
      <PrintHeader title="تقرير رصيد الإجازة الاضطرارية" sub={`العام الميلادي ${year}م`} />
      <table className="mb-4 w-full border-collapse text-sm [&_td]:border [&_td]:border-print-rule [&_td]:p-2"><tbody>
        <tr><td className="font-bold">الاسم</td><td>{current.p.full_name}</td><td className="font-bold">الصفة</td><td>{current.p.kind}</td></tr>
        <tr><td className="font-bold">الرصيد السنوي</td><td>{EMERGENCY_LEAVE_DAYS} أيام</td><td className="font-bold">المعتمد</td><td>{current.s.used} أيام</td></tr>
        <tr><td className="font-bold">المتبقي</td><td className="font-bold">{current.s.remaining} أيام</td><td className="font-bold">الحالة</td><td className="font-bold">{current.s.exhausted ? "انتهى الرصيد" : "الرصيد متاح"}</td></tr>
      </tbody></table>
      <h3 className="mb-2 font-bold">أيام الإجازة الاضطرارية المعتمدة</h3>
      <Days items={current.s.approved.map(d => ({ d, note: "إجازة اضطرارية" }))} empty="لا توجد إجازات اضطرارية معتمدة" />
      <h3 className="mb-2 mt-4 font-bold">أيام الغياب التي لم تُرفع</h3>
      <Days items={current.s.notUploaded.map(r => ({ d: r.absence_date, note: isEmergency(r) ? "اضطرارية — لم تُرفع" : r.excused ? (r.excuse_note || "بعذر") : "بدون عذر" }))} empty="لا توجد أيام غياب غير مرفوعة" />
      <div className="mt-10 grid grid-cols-2 gap-8 text-center text-sm"><div>توقيع المنسوب<br /><br />.....................</div><div>مدير المدرسة<br /><br />.....................</div></div>
    </section>}
  </main>;
}

function Days({ items, empty }: { items: { d: string; note: string }[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return <table className="w-full border-collapse text-sm [&_td]:border [&_th]:border [&_td]:border-print-rule [&_th]:border-print-rule [&_td]:p-1.5 [&_th]:p-1.5"><thead><tr><th>م</th><th>اليوم</th><th>التاريخ</th><th>البيان</th></tr></thead>
    <tbody>{items.map((x, i) => <tr key={`${x.d}-${i}`}><td className="text-center">{i + 1}</td><td>{dayName(x.d)}</td><td>{fmt(x.d)}</td><td>{x.note}</td></tr>)}</tbody></table>;
}
