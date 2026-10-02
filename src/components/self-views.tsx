import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

/** عروض شخصية للقراءة فقط: يرى المستخدم بياناته وحده، وRLS يقصر القراءة على سجلاته. */
const hij = (d: string | null) => { if (!d) return "—"; try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d.slice(0, 10) + "T12:00:00")); } catch { return d; } };
const ar = (n: number) => n.toLocaleString("ar-SA");

export function SelfShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background font-sans text-foreground" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-3 px-5">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="العودة إلى الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
          <h1 className="font-display text-xl">{title}</h1>
          <span className="mr-auto inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground"><Eye className="h-3.5 w-3.5" />عرض فقط</span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-5 pb-16 pt-6">{children}</main>
    </div>
  );
}
const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{children}</p>;
const Card = ({ title, children }: { title: string; children: ReactNode }) => <section className="rounded-2xl border border-border bg-card p-4"><h2 className="mb-3 font-display text-lg">{title}</h2>{children}</section>;

function useMe() {
  const [me, setMe] = useState<{ id: string; full_name: string } | null | undefined>(undefined);
  useEffect(() => { void supabase.auth.getUser().then(async ({ data }) => { const { data: t } = await supabase.from("teachers").select("id, full_name").eq("user_id", data.user?.id ?? "").maybeSingle(); setMe(t ?? null); }); }, []);
  return me;
}

const MCATS: [string, string][] = [["prep", "التحضير"], ["homework", "الواجبات"], ["enrichment", "الإثراءات"], ["exams", "الاختبارات"], ["other", "أعمال المنصة"]];
const MST: Record<string, string> = { done: "منجز", partial: "جزئي", missed: "لم يُنفذ" };
export function MyMadrasati() {
  const me = useMe();
  const [weeks, setWeeks] = useState<{ week: string; rec: Record<string, { status: string; note: string }> }[]>([]);
  useEffect(() => {
    if (!me) return;
    void supabase.from("madrasati_records").select("week_start, category, status, note").eq("teacher_id", me.id).order("week_start", { ascending: false }).limit(500).then(({ data }) => {
      const m = new Map<string, Record<string, { status: string; note: string }>>();
      for (const r of data ?? []) { const w = m.get(r.week_start) ?? {}; w[r.category] = { status: r.status, note: r.note }; m.set(r.week_start, w); }
      setWeeks([...m.entries()].map(([week, rec]) => ({ week, rec })));
    });
  }, [me]);
  return (
    <SelfShell title="تقارير أعمالي في منصة مدرستي">
      {me === undefined ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : !me ? <Empty>لم يُربط حسابك بسجل معلم بعد.</Empty> : !weeks.length ? <Empty>لا توجد تقارير مرصودة لك بعد.</Empty> : weeks.map(({ week, rec }) => {
        const vals = MCATS.map(([k]) => rec[k]?.status).filter(Boolean) as string[];
        const pct = vals.length ? Math.round((vals.reduce((s, v) => s + (v === "done" ? 1 : v === "partial" ? 0.5 : 0), 0) / vals.length) * 100) : null;
        return (
          <Card key={week} title={`أسبوع ${hij(week)}`}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{MCATS.map(([k, l]) => <div key={k} className="rounded-lg border border-border bg-muted/40 p-2 text-center text-xs"><div className="text-muted-foreground">{l}</div><div className="mt-1 font-bold">{MST[rec[k]?.status ?? ""] ?? "لم يُرصد"}</div></div>)}</div>
            <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs"><span>نسبة الإنجاز: <b className="text-primary">{pct === null ? "—" : `${ar(pct)}٪`}</b></span>{rec["note"]?.note && <span className="text-muted-foreground">ملاحظة: {rec["note"].note}</span>}</div>
          </Card>
        );
      })}
    </SelfShell>
  );
}

const WLABEL: Record<string, string> = { sent: "أُرسلت", late: "متأخرة", not: "لم تُرسل", done: "سُلِّم", excellent: "ممتاز", vgood: "جيد جدًا", good: "جيد", none: "لا يوجد متابعة" };
const ITEM: Record<string, string> = { plan: "الخطة الأسبوعية", curriculum: "توزيع المنهج", books: "الكتب المدرسية", notebooks: "دفاتر الطلاب", tasks: "المهام الأدائية", grades: "سجل المتابعة والدرجات", strategies: "استراتيجيات التدريس", tech: "توظيف التقنية والوسائل" };
export function MyTeacherWork() {
  const me = useMe();
  const [groups, setGroups] = useState<[string, { item: string; value: string }[]][]>([]);
  useEffect(() => {
    if (!me) return;
    void supabase.from("teacher_work_records").select("period_key, item, value, updated_at").eq("teacher_id", me.id).order("updated_at", { ascending: false }).limit(1000).then(({ data }) => {
      const m = new Map<string, { item: string; value: string }[]>();
      for (const r of data ?? []) { if (!r.value) continue; const a = m.get(r.period_key) ?? []; a.push({ item: r.item, value: r.value }); m.set(r.period_key, a); }
      setGroups([...m.entries()]);
    });
  }, [me]);
  const label = (k: string) => k.startsWith("sem") ? `الفصل الدراسي ${k.slice(3, 4) === "2" ? "الثاني" : "الأول"}` : /^\d{4}-\d{2}-\d{2}$/.test(k) ? `أسبوع ${hij(k)}` : k;
  return (
    <SelfShell title="متابعة أعمالي">
      {me === undefined ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : !me ? <Empty>لم يُربط حسابك بسجل معلم بعد.</Empty> : !groups.length ? <Empty>لا توجد متابعة مرصودة لك بعد.</Empty> : groups.map(([k, rows]) => (
        <Card key={k} title={label(k)}>
          <ul className="grid gap-2 sm:grid-cols-2">{rows.map((r) => <li key={r.item} className="flex justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm"><span>{ITEM[r.item] ?? r.item}</span><b className="text-primary">{WLABEL[r.value] ?? r.value}</b></li>)}</ul>
        </Card>
      ))}
    </SelfShell>
  );
}

type Plan = { id: string; task: string; activity_type: string; exec_date: string; method: string; targets: string; owner: string; indicator: string };
type Meet = { id: string; title: string; meeting_date: string | null; day_name: string; status: string; leader_id: string | null; member_ids: string[]; notes: string };
type Prog = { id: string; name: string; provider: string; program_type: string; mode: string; duration: number; duration_unit: string; year: number; date_from: string | null };
export function MyGrowth() {
  const me = useMe();
  const [plan, setPlan] = useState<Plan[]>([]); const [plc, setPlc] = useState<Meet[]>([]); const [progs, setProgs] = useState<Prog[]>([]);
  useEffect(() => {
    if (!me) return;
    void Promise.all([
      supabase.from("pd_plan_items").select("*").order("sort"),
      supabase.from("plc_meetings").select("id, title, meeting_date, day_name, status, leader_id, member_ids, notes").order("meeting_date"),
      supabase.from("pd_programs").select("id, name, provider, program_type, mode, duration, duration_unit, year, date_from").eq("teacher_id", me.id).order("date_from", { ascending: false }),
    ]).then(([a, b, c]) => { setPlan((a.data ?? []) as Plan[]); setPlc((b.data ?? []) as Meet[]); setProgs((c.data ?? []) as Prog[]); });
  }, [me]);
  const hours = (p: Prog) => (p.duration_unit === "days" ? p.duration * 5 : p.duration);
  const year = new Date().getFullYear();
  const yearHours = progs.filter((p) => p.year === year).reduce((s, p) => s + hours(p), 0);
  return (
    <SelfShell title="نموي المهني">
      {me === undefined ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : !me ? <Empty>لم يُربط حسابك بسجل معلم بعد.</Empty> : <>
        <Card title="خطة النمو المهني للمدرسة">
          {!plan.length ? <p className="text-sm text-muted-foreground">لم تُعتمد خطة بعد.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead><tr className="border-b border-border text-xs text-muted-foreground"><th className="p-2 text-right">المهمة</th><th className="p-2">النشاط</th><th className="p-2">التنفيذ</th><th className="p-2">الأسلوب</th><th className="p-2">المستهدفون</th><th className="p-2">المسؤول</th></tr></thead>
            <tbody>{plan.map((p) => <tr key={p.id} className="border-b border-border/60"><td className="p-2">{p.task}</td><td className="p-2 text-center">{p.activity_type}</td><td className="p-2 text-center">{p.exec_date}</td><td className="p-2 text-center">{p.method}</td><td className="p-2 text-center">{p.targets}</td><td className="p-2 text-center">{p.owner}</td></tr>)}</tbody></table></div>}
        </Card>
        <Card title="مجتمعات التعلم المهنية">
          {!plc.length ? <p className="text-sm text-muted-foreground">لست مدرجًا في أي مجتمع تعلم حاليًا.</p> : <ul className="space-y-2">{plc.map((m) => <li key={m.id} className="rounded-lg border border-border bg-muted/40 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><b>{m.title}</b><span className={`rounded-full px-2 py-0.5 text-[11px] ${m.status === "done" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{m.status === "done" ? "منجز" : "مجدول"}</span></div><div className="mt-1 text-xs text-muted-foreground">{m.day_name} {hij(m.meeting_date)} · صفتك: {m.leader_id === me.id ? "قائد المجتمع" : "عضو"}</div>{m.notes && <p className="mt-1 text-xs">{m.notes}</p>}</li>)}</ul>}
        </Card>
        <Card title="التطوير المهني المستمر">
          <div className="mb-3 rounded-lg border border-border bg-muted/40 p-3 text-sm">ساعاتك هذا العام: <b className="text-primary">{ar(yearHours)}</b> من ٢٥ ساعة<div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${Math.min(100, (yearHours / 25) * 100)}%` }} /></div></div>
          {!progs.length ? <p className="text-sm text-muted-foreground">لا توجد برامج مسجلة لك.</p> : <ul className="space-y-2">{progs.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2 border-b border-border py-2 text-sm"><span><b>{p.name}</b><span className="block text-xs text-muted-foreground">{p.provider} · {p.program_type} · {p.mode}</span></span><span className="text-xs">{ar(hours(p))} ساعة · {hij(p.date_from)}</span></li>)}</ul>}
        </Card>
      </>}
    </SelfShell>
  );
}
