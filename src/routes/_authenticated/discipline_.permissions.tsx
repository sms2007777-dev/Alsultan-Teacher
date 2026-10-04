import { mergeDual } from "@/lib/people";
import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Clock3, FileCheck2, LogOut, Plus, Printer, Save, ShieldCheck, Trash2, UserRoundCheck, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import moeLogo from "@/assets/moe-official-logo.png";
import { classLabel } from "@/lib/schedule-utils";

export const Route = createFileRoute("/_authenticated/discipline_/permissions")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher && !context.isStaff) throw redirect({ to: "/dashboard" });
  },
  head: () => ({ meta: [
    { title: "الاستئذان | منصة السلطان الذكية" },
    { name: "description", content: "تسجيل واعتماد الاستئذان بدون حصص أو مع تأمين الحصص." },
    { property: "og:title", content: "الاستئذان | منصة السلطان الذكية" },
    { property: "og:description", content: "نماذج الاستئذان وتأمين الحصص والاعتماد." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: PermissionsPage,
});

type Person = { id: string; full_name: string; staff: boolean; role: string };
type SecuredPeriod = { period: number; grade: string; section: string; subject: string; substitute: string };
type Permission = { id: string; person_id: string; person_name: string; is_staff: boolean; request_date: string; permission_type: "without_classes" | "with_secured_classes"; start_time: string; end_time: string; reason: string; secured_periods: SecuredPeriod[]; status: "pending" | "approved" | "rejected"; admin_note: string; created_at: string };
const coll = new Intl.Collator("ar-SA");
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const hijri = (d: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${d}T12:00:00`));
const blankPeriod = (n = 1): SecuredPeriod => ({ period: n, grade: "", section: "", subject: "", substitute: "" });

function PermissionsPage() {
  const { isAdmin, user } = Route.useRouteContext();
  const [people, setPeople] = useState<Person[]>([]);
  const [records, setRecords] = useState<Permission[]>([]);
  const [type, setType] = useState<Permission["permission_type"]>("without_classes");
  const [personId, setPersonId] = useState("");
  const [date, setDate] = useState(today());
  const [start, setStart] = useState("10:00");
  const [end, setEnd] = useState("11:00");
  const [reason, setReason] = useState("");
  const [periods, setPeriods] = useState<SecuredPeriod[]>([blankPeriod()]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [dir, setDir] = useState<{ people: string[]; classes: string[] }>({ people: [], classes: [] });
  const [printing, setPrinting] = useState<Permission | null>(null);

  async function load() {
    supabase.rpc("permission_directory" as never).then(({ data }) => { const d = (data ?? {}) as { people?: string[]; classes?: string[] }; setDir({ people: [...new Set(d.people ?? [])].sort(coll.compare), classes: d.classes ?? [] }); });
    const [t, s, r] = await Promise.all([
      supabase.from("teachers").select("id,full_name,user_id"),
      supabase.from("staff").select("id,full_name,position,user_id").eq("is_active", true),
      supabase.from("permission_requests").select("*").order("request_date", { ascending: false }).order("created_at", { ascending: false }),
    ]);
    const all: Person[] = mergeDual<Person>([
      ...(t.data ?? []).map((x) => ({ id: x.id, full_name: x.full_name, staff: false, role: "معلم", user_id: x.user_id })),
      ...(s.data ?? []).map((x) => ({ id: x.id, full_name: x.full_name, staff: true, role: x.position || "إداري", user_id: x.user_id })),
    ]).filter((x) => isAdmin || x.user_id === user.id).sort((a, b) => coll.compare(a.full_name, b.full_name));
    setPeople(all);
    setPersonId((old) => old || all[0]?.id || "");
    setRecords((r.data ?? []).map((x) => ({ ...x, secured_periods: Array.isArray(x.secured_periods) ? x.secured_periods as unknown as SecuredPeriod[] : [] })) as Permission[]);
  }
  useEffect(() => { load(); }, []);

  const selected = people.find((p) => p.id === personId);
  const stats = useMemo(() => ({ pending: records.filter((r) => r.status === "pending").length, approved: records.filter((r) => r.status === "approved").length, secured: records.filter((r) => r.permission_type === "with_secured_classes").length }), [records]);
  const validPeriods = periods.filter((p) => p.section.trim() && p.substitute.trim());

  async function save() {
    if (!selected || !date || !start || !end || end <= start) return setMsg("تحقق من الاسم ووقت بداية ونهاية الاستئذان.");
    if (type === "with_secured_classes" && !validPeriods.length) return setMsg("أضف حصة مؤمّنة واحدة على الأقل مع الفصل واسم المعلم المؤمّن.");
    setBusy(true); setMsg("");
    const { error } = await supabase.from("permission_requests").insert({ person_id: selected.id, person_name: selected.full_name, is_staff: selected.staff, request_date: date, permission_type: type, start_time: start, end_time: end, reason: reason.trim(), secured_periods: type === "with_secured_classes" ? validPeriods : [], created_by: user.id });
    setBusy(false);
    if (error) return setMsg("تعذّر حفظ الاستئذان.");
    setReason(""); setPeriods([blankPeriod()]); setMsg("تم حفظ طلب الاستئذان ✓"); await load();
  }

  async function setStatus(id: string, status: Permission["status"]) {
    const { error } = await supabase.from("permission_requests").update({ status }).eq("id", id);
    setMsg(error ? "تعذّر تحديث حالة الطلب." : status === "approved" ? "تم اعتماد الاستئذان ✓" : "تم رفض الاستئذان.");
    if (!error) await load();
  }
  async function remove(id: string) {
    if (!window.confirm("حذف طلب الاستئذان؟")) return;
    const { error } = await supabase.from("permission_requests").delete().eq("id", id);
    setMsg(error ? "تعذّر الحذف." : "تم حذف الطلب."); if (!error) await load();
  }
  function print(r: Permission) { setPrinting(r); setTimeout(() => printPage(), 120); }

  return <div dir="rtl" className="min-h-screen bg-background pb-24 text-foreground">
    <style>{`.permission-print{display:none}@media print{@page{size:A4 portrait;margin:14mm}body>*:not(.permission-print){display:none!important}.permission-print{display:block!important;color:#000;background:#fff;font-size:11pt}.permission-print table{width:100%;border-collapse:collapse}.permission-print th,.permission-print td{border:1px solid #444;padding:7px}.permission-print th{background:#e8eef5!important}.permission-print .signatures{display:grid;grid-template-columns:1fr 1fr;gap:18mm;margin-top:20mm;text-align:center}}`}</style>
    <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md"><div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8"><Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link><div className="ds-glyph h-10 w-10"><LogOut className="h-5 w-5" /></div><div><h1 className="font-display text-xl">الاستئذان</h1><p className="text-xs text-muted-foreground">طلب واضح · تأمين الحصص · اعتماد مباشر</p></div></div></header>
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-8">
      <section className="grid gap-3 sm:grid-cols-3">
        <Stat icon={Clock3} label="بانتظار الاعتماد" value={stats.pending} />
        <Stat icon={FileCheck2} label="طلبات معتمدة" value={stats.approved} />
        <Stat icon={ShieldCheck} label="مع تأمين حصص" value={stats.secured} />
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
        <div className="space-y-5">
          <div className="flex rounded-lg border border-border bg-card p-1">
            <Button className="flex-1" variant={type === "without_classes" ? "default" : "ghost"} onClick={() => setType("without_classes")}><Clock3 />استئذان بدون حصص</Button>
            <Button className="flex-1" variant={type === "with_secured_classes" ? "default" : "ghost"} onClick={() => setType("with_secured_classes")}><ShieldCheck />استئذان مع تأمين حصص</Button>
          </div>
          <div className="space-y-4 rounded-lg border border-border bg-card p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="الاسم"><select value={personId} onChange={(e) => setPersonId(e.target.value)} className="h-11 w-full rounded-md border border-border bg-background px-3 text-sm">{people.map((p) => <option key={`${p.staff}-${p.id}`} value={p.id}>{p.full_name} — {p.role}</option>)}</select></Field>
              <Field label="التاريخ"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 w-full rounded-md border border-border bg-background px-3 text-sm" /><span className="mt-1 block text-xs text-gold">{hijri(date)}</span></Field>
              <Field label="من الساعة"><input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="h-11 w-full rounded-md border border-border bg-background px-3 text-sm" /></Field>
              <Field label="إلى الساعة"><input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="h-11 w-full rounded-md border border-border bg-background px-3 text-sm" /></Field>
            </div>
            <Field label="سبب الاستئذان"><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="يُكتب السبب باختصار" className="w-full rounded-md border border-border bg-background p-3 text-sm" /></Field>
          </div>

          {type === "with_secured_classes" && <div className="space-y-3 rounded-lg border border-border bg-card p-5">
            <div className="flex items-center justify-between"><div><h2 className="font-display">خطة تأمين الحصص</h2><p className="text-xs text-muted-foreground">حدد كل حصة واسم من سيؤمّنها</p></div><Button variant="outline" size="sm" onClick={() => setPeriods([...periods, blankPeriod(Math.min(8, Math.max(0, ...periods.map((x) => x.period)) + 1))])}><Plus />إضافة حصة</Button></div>
            {periods.map((p, i) => <div key={i} className="grid gap-2 border-t border-border pt-3 first:border-t-0 sm:grid-cols-[110px_1fr_1.4fr_40px]">
              <select value={p.period} aria-label="رقم الحصة" onChange={(e) => changePeriod(i, "period", Number(e.target.value))} className="h-10 rounded-md border border-border bg-background px-2 text-sm">{[1,2,3,4,5,6,7,8].map((n) => <option key={n} value={n}>الحصة {ar(n)}</option>)}</select>
              <select value={p.section} aria-label="الفصل" onChange={(e) => changePeriod(i, "section", e.target.value)} className="h-10 rounded-md border border-border bg-background px-2 text-sm"><option value="">اختر الفصل</option>{dir.classes.map((c) => <option key={c} value={c}>{c}</option>)}</select>
              <select value={p.substitute} aria-label="المعلم المؤمّن" onChange={(e) => changePeriod(i, "substitute", e.target.value)} className="h-10 rounded-md border border-border bg-background px-2 text-sm"><option value="">اختر المعلم المؤمّن</option>{dir.people.map((n) => <option key={n} value={n}>{n}</option>)}</select>
              <Button variant="ghost" size="icon" aria-label="حذف الحصة" disabled={periods.length === 1} onClick={() => setPeriods(periods.filter((_, x) => x !== i))}><Trash2 className="text-destructive" /></Button>
            </div>)}
            
          </div>}
          {msg && <p className="rounded-md border border-border bg-muted/50 p-3 text-sm">{msg}</p>}
          <Button size="lg" className="w-full" disabled={busy || !personId} onClick={save}><Save />{busy ? "جارٍ الحفظ…" : "حفظ طلب الاستئذان"}</Button>
        </div>

        <aside className="space-y-3">
          <div><h2 className="font-display text-xl">سجل الاستئذان</h2><p className="text-xs text-muted-foreground">الأحدث أولاً</p></div>
          {!records.length && <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">لا توجد طلبات استئذان بعد.</div>}
          {records.map((r) => <article key={r.id} className="space-y-3 rounded-lg border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-2"><div><h3 className="font-bold">{r.person_name}</h3><p className="mt-1 text-xs text-muted-foreground">{hijri(r.request_date)} · {r.start_time}—{r.end_time}</p></div><Status value={r.status} /></div>
            <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-muted px-2 py-1">{r.permission_type === "without_classes" ? "بدون حصص" : `تأمين ${ar(r.secured_periods.length)} حصة`}</span>{r.reason && <span className="rounded-full bg-muted px-2 py-1">{r.reason}</span>}{r.secured_periods.length > 0 && <div className="space-y-1 border-r-2 border-gold pr-3 text-xs">{r.secured_periods.map((p, i) => <p key={i}>الحصة {ar(p.period)} · {classLabel(p.grade, p.section)}{p.subject ? ` · ${p.subject}` : ""} — <b>{p.substitute}</b></p>)}</div>}</div>
            {r.secured_periods.length > 0 && <div className="space-y-1 border-r-2 border-gold pr-3 text-xs">{r.secured_periods.map((p, i) => <p key={i}>الحصة {ar(p.period)} · {[p.grade, p.section].filter(Boolean).join(" ")}{p.subject ? ` · ${p.subject}` : ""} — <b>{p.substitute}</b></p>)}</div>}
            <div className="flex flex-wrap gap-2 border-t border-border pt-3"><Button size="sm" variant="outline" onClick={() => print(r)}><Printer />طباعة</Button>{isAdmin && r.status === "pending" && <><Button size="sm" onClick={() => setStatus(r.id, "approved")}><Check />اعتماد</Button><Button size="sm" variant="destructive" onClick={() => setStatus(r.id, "rejected")}><X />رفض</Button></>} {(isAdmin || r.status === "pending") && <Button size="icon" variant="ghost" aria-label="حذف" onClick={() => remove(r.id)}><Trash2 className="text-destructive" /></Button>}</div>
          </article>)}
        </aside>
      </section>
    </main>
    {printing && <section className="permission-print">
      <div className="mb-6 text-center"><img src={moeLogo} alt="وزارة التعليم" className="mx-auto h-20 w-32 object-contain" /><h1 className="mt-3 text-xl font-bold">نموذج استئذان</h1></div>
      <table><tbody><tr><th>الاسم</th><td colSpan={3}>{printing.person_name}</td></tr><tr><th>التاريخ</th><td>{hijri(printing.request_date)}</td><th>نوع الاستئذان</th><td>{printing.permission_type === "without_classes" ? "بدون حصص" : "مع تأمين حصص"}</td></tr><tr><th>من الساعة</th><td>{printing.start_time}</td><th>إلى الساعة</th><td>{printing.end_time}</td></tr><tr><th>السبب</th><td colSpan={3}>{printing.reason || "—"}</td></tr></tbody></table>
      {printing.secured_periods.length > 0 && <><h2 className="my-4 text-center font-bold">بيان الحصص المؤمّنة</h2><table><thead><tr><th>الحصة</th><th>الفصل</th><th>المؤمّن للحصة</th><th>التوقيع</th></tr></thead><tbody>{printing.secured_periods.map((p, i) => <tr key={i}><td>{ar(p.period)}</td><td>{classLabel(p.grade, p.section)}</td><td>{p.substitute}</td><td className="h-12" /></tr>)}</tbody></table></>}
      <div className="signatures"><div>مقدم الطلب<br /><br />التوقيع: …………………………</div><div>اعتماد الإدارة<br /><br />التوقيع: …………………………</div></div>
    </section>}
  </div>;

  function changePeriod(index: number, key: keyof SecuredPeriod, value: string | number) { setPeriods(periods.map((p, i) => i === index ? { ...p, [key]: value } : p)); }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="block text-xs font-medium text-muted-foreground"><span className="mb-1.5 block">{label}</span>{children}</label>; }
function Stat({ icon: Icon, label, value }: { icon: typeof Clock3; label: string; value: number }) { return <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-4"><div className="ds-glyph h-11 w-11"><Icon className="h-5 w-5" /></div><div><div className="font-display text-2xl">{ar(value)}</div><div className="text-xs text-muted-foreground">{label}</div></div></div>; }
function Status({ value }: { value: Permission["status"] }) { const map = { pending: ["بانتظار الاعتماد", "bg-gold/15 text-gold"], approved: ["معتمد", "bg-primary/10 text-primary"], rejected: ["مرفوض", "bg-destructive/10 text-destructive"] } as const; return <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${map[value][1]}`}>{map[value][0]}</span>; }