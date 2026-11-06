import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Ban, ClipboardCheck, Loader2, Plus, Printer, Save, Search, Trash2, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { listPlatformUsers } from "@/lib/delivery.functions";
import { dueInfo, type DueState } from "@/lib/delivery-due";
import { DeliveryTeacherReport } from "@/components/delivery-teacher-report";

export const Route = createFileRoute("/_authenticated/plans_/delivery")({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: "/plans" }); },
  head: () => ({
    meta: [
      { title: "متابعة الإنجاز والتسليم | منصة السلطان الذكية" },
      { name: "description", content: "متابعة إنجاز وتسليم بنود المتابعة لجميع مستخدمي المنصة مع تقرير فوري." },
      { property: "og:title", content: "متابعة الإنجاز والتسليم | منصة السلطان الذكية" },
      { property: "og:description", content: "حالة كل مستخدم ونسبة الإنجاز وطباعة التقرير." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DeliveryPage,
});

import { isDone, isCounted, mergeEntries, visibleEntries, type DSt } from "@/lib/delivery-report";
type St = DSt;
type Entry = { user_id: string; name: string; role: string; status: St; cols?: Record<string, St> };
type Col = { key: string; title: string; preset?: string | null };
type Rec = { id: string; title: string; followup_date: string; notes: string; entries: Entry[]; updated_at: string; preset?: string | null; with_signature?: boolean; columns?: Col[]; due_date?: string | null; excluded?: string[] | null };
// كل خلايا السجل (البند الرئيسي + الأعمدة الإضافية) لحساب الإحصاءات
const cellsOf = (r: { entries: Entry[]; columns?: Col[] }) => r.entries.flatMap((e) => [{ status: e.status }, ...(r.columns ?? []).map((c) => ({ status: e.cols?.[c.key] ?? ("not" as St) }))]);
type Src = "remedial" | "results" | "perf" | "curriculum" | "madrasati";
// بنود جاهزة؛ ما له مصدر في المنصة يُرصد تلقائيًا «تم التسليم» لمن لديه بيانات، والباقي يدوي
const PRESETS: { key: string; title: string; src?: Src }[] = [
  { key: "remedial", title: "الخطة العلاجية", src: "remedial" },
  { key: "support", title: "خطط الدعم" },
  { key: "results", title: "تحليل النتائج", src: "results" },
  { key: "portfolio", title: "ملف الإنجاز", src: "perf" },
  { key: "strategies", title: "توثيق الاستراتيجيات التدريسية" },
  { key: "tasks", title: "المهام الأدائية للطلاب" },
  { key: "madrasati", title: "تحضير منصة مدرستي", src: "madrasati" },
  { key: "weekly", title: "الخطة الأسبوعية" },
  { key: "curriculum", title: "توزيع المنهج", src: "curriculum" },
  { key: "grades", title: "رصد الدرجات" },
  { key: "books", title: "متابعة الكتب" },
  { key: "log", title: "سجل المتابعة" },
  { key: "tech", title: "توظيف التقنية" },
];
async function sourceUsers(src: Src): Promise<Set<string>> {
  const out = new Set<string>();
  const { data: ts } = await supabase.from("teachers").select("id, user_id");
  const tu = new Map((ts ?? []).map((t) => [t.id, t.user_id as string | null]));
  const addT = (id: string | null) => { const u = id ? tu.get(id) : null; if (u) out.add(u); };
  if (src === "remedial" || src === "results") {
    const { data } = await supabase.from("result_analyses").select("created_by, teacher_ids, plan_title");
    for (const r of data ?? []) {
      if (src === "remedial" && !String(r.plan_title ?? "").trim()) continue;
      const ids = (r.teacher_ids ?? []) as string[];
      if (ids.length) ids.forEach(addT); else if (r.created_by) out.add(r.created_by);
    }
  } else if (src === "perf") {
    const { data } = await supabase.from("perf_evidence").select("user_id, category").neq("category", "nafes");
    for (const r of data ?? []) out.add(r.user_id);
  } else if (src === "curriculum") {
    const { data } = await supabase.from("curriculum_plans").select("teacher_id");
    for (const r of data ?? []) addT(r.teacher_id);
  } else {
    const { data } = await supabase.from("madrasati_records").select("teacher_id").eq("status", "done");
    for (const r of data ?? []) addT(r.teacher_id);
  }
  return out;
}
type U = { id: string; name: string; role: string };

const ST: Record<St, { label: string; cls: string }> = {
  finished: { label: "تم الانتهاء", cls: "border-success bg-success/15 text-success" },
  delivered: { label: "تم التسليم", cls: "border-primary bg-primary/10 text-primary" },
  not: { label: "لم يتم", cls: "border-destructive bg-destructive/10 text-destructive" },
  not_delivered: { label: "لم يتم التسليم", cls: "border-destructive bg-destructive/15 text-destructive" },
  no_students: { label: "لا يوجد طلاب", cls: "border-border bg-muted text-muted-foreground" },
  excellent: { label: "ممتاز", cls: "border-gold bg-gold/15 text-gold" },
  very_good: { label: "جيد جدًا", cls: "border-success bg-success/10 text-success" },
  good: { label: "جيد", cls: "border-primary bg-primary/5 text-primary" },
};
const ad = (n: number | string) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
const today = () => new Date().toISOString().slice(0, 10);
const hijri = (d: string) => { try { return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d + "T12:00:00")); } catch { return d; } };
const DUE_CLS: Record<DueState, string> = { ok: "border-border text-muted-foreground", soon: "border-gold bg-gold/10 text-gold", today: "border-gold bg-gold/15 text-gold", over: "border-destructive bg-destructive/10 text-destructive" };
function deliveryStats(entries: { status: St }[]) {
  const total = entries.filter((e) => isCounted(e.status)).length;
  const finished = entries.filter((e) => e.status === "finished").length;
  const delivered = entries.filter((e) => e.status === "delivered").length;
  const done = entries.filter((e) => isDone(e.status)).length;
  return { total, finished, delivered, done, remaining: total - done, pct: total ? Math.round((done / total) * 100) : 0 };
}

function DeliveryPage() {
  const fetchUsers = useServerFn(listPlatformUsers);
  const [list, setList] = useState<Rec[]>([]);
  const [users, setUsers] = useState<U[]>([]);
  const [loading, setLoading] = useState(true);
  const [cur, setCur] = useState<Rec | null>(null);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState("");
  const [printing, setPrinting] = useState(false);
  const [reports, setReports] = useState(false);
  const [ex, setEx] = useState<Set<string>>(new Set());
  const [exList, setExList] = useState<U[]>([]);
  const [manage, setManage] = useState(false);
  const [mq, setMq] = useState("");
  const [orig, setOrig] = useState<Rec | null>(null);

  useEffect(() => {
    void (async () => {
      const [{ data }, us, xc] = await Promise.all([
        supabase.from("delivery_followups").select("*").order("followup_date", { ascending: false }),
        fetchUsers().catch((e: Error) => { toast.error(e.message); return [] as U[]; }),
        supabase.from("delivery_exclusions").select("user_id, name, role"),
      ]);
      setList((data ?? []) as unknown as Rec[]);
      setUsers(us);
      const xs = (xc.data ?? []) as { user_id: string; name: string; role: string }[];
      setEx(new Set(xs.map((x) => x.user_id)));
      setExList(xs.map((x) => ({ id: x.user_id, name: x.name, role: x.role })));
      setLoading(false);
    })();
  }, [fetchUsers]);

  // منصة الأسماء الصالحة: من لم يُستبعد دائمًا
  const pool = useMemo(() => users.filter((u) => !ex.has(u.id)), [users, ex]);
  // البند كما يُعرض: يُخفي المستبعدين دون المساس ببياناتهم المحفوظة
  const view = (r: Rec): Rec => ({ ...r, entries: visibleEntries(r, ex) });

  // دمج أي مستخدم جديد تلقائيًا في البند المفتوح
  const withAll = (r: Rec): Rec => {
    const have = new Set([...r.entries.map((e) => e.user_id), ...((r.excluded ?? []) as string[])]);
    const extra = pool.filter((u) => !have.has(u.id)).map((u) => ({ user_id: u.id, name: u.name, role: u.role, status: "not" as St }));
    return extra.length ? { ...r, entries: [...r.entries, ...extra] } : r;
  };
  const startNew = (p?: (typeof PRESETS)[number]) => { setOrig(null); setCur({ id: "", title: p?.title ?? "", preset: p?.key ?? null, with_signature: true, followup_date: today(), due_date: "", notes: "", entries: pool.map((u) => ({ user_id: u.id, name: u.name, role: u.role, status: "not" })), updated_at: "", excluded: [] }); };
  const [syncing, setSyncing] = useState(false);
  const curSrc = PRESETS.find((p) => p.key === cur?.preset)?.src;
  const cols = cur?.columns ?? [];
  const srcOf = (p?: string | null) => PRESETS.find((x) => x.key === p)?.src;
  const anySrc = !!curSrc || cols.some((c) => srcOf(c.preset));
  const [newCol, setNewCol] = useState("");
  const addCol = () => {
    if (!cur || !newCol.trim()) return;
    const p = PRESETS.find((x) => x.key === newCol);
    const col: Col = { key: crypto.randomUUID().slice(0, 8), title: p ? p.title : newCol.trim(), preset: p?.key ?? null };
    setCur({ ...cur, columns: [...cols, col] }); setNewCol("");
  };
  const delCol = (k: string) => cur && confirm("حذف هذا العمود؟") && setCur({ ...cur, columns: cols.filter((c) => c.key !== k) });
  const setCell = (id: string, k: string, v: St) => cur && setCur({ ...cur, entries: cur.entries.map((e) => e.user_id === id ? { ...e, cols: { ...e.cols, [k]: v } } : e) });
  const setColAll = (k: string, v: St) => cur && setCur({ ...cur, entries: cur.entries.map((e) => ({ ...e, cols: { ...e.cols, [k]: v } })) });
  const sync = async () => {
    if (!cur || !anySrc) return;
    setSyncing(true);
    try {
      let n = 0;
      const cache = new Map<Src, Set<string>>();
      const get = async (x: Src) => { if (!cache.has(x)) cache.set(x, await sourceUsers(x)); return cache.get(x)!; };
      const main = curSrc ? await get(curSrc) : null;
      const colSets = await Promise.all(cols.map(async (c) => { const x = srcOf(c.preset); return x ? await get(x) : null; }));
      // يرفع «لم يتم» فقط إلى «تم التسليم» ولا يغيّر ما اخترته يدويًا
      const entries = cur.entries.map((e) => {
        const ne = { ...e, cols: { ...e.cols } };
        if (main && e.status === "not" && main.has(e.user_id)) { ne.status = "delivered"; n++; }
        cols.forEach((c, i) => { const set = colSets[i]; if (set && (ne.cols[c.key] ?? "not") === "not" && set.has(e.user_id)) { ne.cols[c.key] = "delivered"; n++; } });
        return ne;
      });
      setCur({ ...cur, entries });
      toast.success(n ? `رُصد ${ad(n)} تلقائيًا من بيانات المنصة` : "لا توجد بيانات جديدة للرصد");
    } catch { toast.error("تعذر جلب البيانات"); }
    setSyncing(false);
  };
  const setAll = (s: St) => cur && setCur({ ...cur, entries: cur.entries.map((e) => ({ ...e, status: s })) });
  const setOne = (id: string, s: St) => cur && setCur({ ...cur, entries: cur.entries.map((e) => e.user_id === id ? { ...e, status: s } : e) });

  // استبعاد دائم: من كل البنود الجديدة (البيانات المحفوظة تبقى كما هي)
  const excludeForever = async (u: U) => {
    if (ex.has(u.id)) return;
    const { error } = await supabase.from("delivery_exclusions").insert({ user_id: u.id, name: u.name, role: u.role });
    if (error) { toast.error("تعذر الاستبعاد"); return; }
    setEx((s) => new Set(s).add(u.id));
    setExList((l) => [...l, u]);
    toast.success(`استُبعد ${u.name} من كل البنود الجديدة`);
  };
  const restoreForever = async (u: U) => {
    const { error } = await supabase.from("delivery_exclusions").delete().eq("user_id", u.id);
    if (error) { toast.error("تعذر الإرجاع"); return; }
    setEx((s) => { const n = new Set(s); n.delete(u.id); return n; });
    setExList((l) => l.filter((x) => x.id !== u.id));
    toast.success(`رُجع ${u.name} إلى البنود`);
  };
  // استبعاد من هذا البند فقط
  const restoreOne = (e: Entry) => cur && setCur({ ...cur, entries: [...cur.entries, e], excluded: (cur.excluded ?? []).filter((id) => id !== e.user_id) });
  const dropOne = (e: Entry) => {
    if (!cur) return;
    const gone = e;
    setCur({ ...cur, entries: cur.entries.filter((x) => x.user_id !== e.user_id), excluded: [...new Set([...(cur.excluded ?? []), e.user_id])] });
    toast(`استُبعد ${e.name} من هذا البند`, {
      action: { label: "استبعاده من كل البنود", onClick: () => void excludeForever({ id: gone.user_id, name: gone.name, role: gone.role }) },
      cancel: { label: "تراجع", onClick: () => restoreOne(gone) },
    });
  };

  const save = async () => {
    if (!cur) return;
    if (!cur.title.trim()) { toast.error("اكتب بند المتابعة"); return; }
    setSaving(true);
    const entries = orig ? mergeEntries(cur.entries, orig.entries, ex) : cur.entries;
    const row = { title: cur.title.trim(), preset: cur.preset ?? null, with_signature: !!cur.with_signature, columns: (cur.columns ?? []) as never, followup_date: cur.followup_date, due_date: cur.due_date || null, notes: cur.notes, entries: entries as never, excluded: (cur.excluded ?? []) as never };
    const res = cur.id
      ? await supabase.from("delivery_followups").update(row).eq("id", cur.id).select().single()
      : await supabase.from("delivery_followups").insert(row).select().single();
    setSaving(false);
    if (res.error) { toast.error("تعذر الحفظ"); return; }
    const saved = res.data as unknown as Rec;
    setList((l) => [saved, ...l.filter((x) => x.id !== saved.id)].sort((a, b) => b.followup_date.localeCompare(a.followup_date)));
    setCur(saved);
    toast.success("تم الحفظ");
  };
  const remove = async (r: Rec) => {
    if (!confirm(`حذف بند «${r.title}»؟`)) return;
    const { error } = await supabase.from("delivery_followups").delete().eq("id", r.id);
    if (error) { toast.error("تعذر الحذف"); return; }
    setList((l) => l.filter((x) => x.id !== r.id));
    if (cur?.id === r.id) setCur(null);
  };
  const doPrint = () => { setPrinting(true); setTimeout(() => { printPage(); setTimeout(() => setPrinting(false), 800); }, 300); };

  const stats = useMemo(() => deliveryStats(cur ? cellsOf(cur) : []), [cur]);
  const shown = useMemo(() => (cur?.entries ?? []).filter((e) => !q.trim() || e.name.includes(q.trim()) || e.role.includes(q.trim())), [cur, q]);

  if (printing && cur) return <PrintDoc r={cur} />;

  return (
    <div dir="rtl" className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex items-center gap-3">
        {cur
          ? <button onClick={() => setCur(null)} className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></button>
          : <Link to="/plans" className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></Link>}
        <div className="section-nav-glyph h-11 w-11"><ClipboardCheck className="h-6 w-6" /></div>
        <div>
          <h1 className="text-2xl font-extrabold">متابعة الإنجاز والتسليم</h1>
          <p className="text-xs text-muted-foreground">بنود متابعة لجميع مستخدمي المنصة ({ad(pool.length)} مستخدمًا){ex.size > 0 && ` · ${ad(ex.size)} مستبعدًا`}</p>
        </div>
      </div>

      {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        : reports && !cur ? <DeliveryTeacherReport list={list as never} users={pool} onBack={() => setReports(false)} />
        : !cur ? (
          <div className="space-y-3">
            <button onClick={() => setReports(true)} className="flex w-full items-center justify-between gap-3 rounded-2xl border border-gold bg-gold/10 p-4 text-right transition hover:-translate-y-0.5 hover:shadow-md"><span><b className="block text-lg font-extrabold text-primary">📜 تقرير المعلم بإنجازه وتسليمه</b><span className="text-xs text-muted-foreground">تقرير لكل معلم بما سلّمه وما لم يسلّمه، يُطبع أو يُرسل خطابًا يوقّع عليه بالعلم</span></span><ArrowRight className="h-5 w-5 rotate-180 text-gold" /></button>
            <div className="rounded-xl border border-border bg-card p-3">
              <button onClick={() => setManage((v) => !v)} className="flex w-full items-center justify-between gap-3 text-right">
                <span><b className="block text-sm font-extrabold">🚫 أسماء مستثناة من كل البنود</b><span className="text-xs text-muted-foreground">من تستبعدهم لا يظهرون في أي بند جديد، وبياناتهم المحفوظة تبقى كما هي</span></span>
                <span className="shrink-0 rounded-full border border-border px-3 py-1 text-sm font-extrabold text-primary">{ad(exList.length)}</span>
              </button>
              {manage && (
                <div className="mt-3">
                  <div className="relative mb-2"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input value={mq} onChange={(e) => setMq(e.target.value)} placeholder="ابحث باسم الموظف" className="w-full rounded-lg border border-input bg-background py-2 pl-3 pr-9 text-sm" /></div>
                  <div className="max-h-72 space-y-1 overflow-y-auto">
                    {users.filter((u) => !mq.trim() || u.name.includes(mq.trim()) || u.role.includes(mq.trim())).map((u) => (
                      <div key={u.id} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2">
                        <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{u.name}</p><p className="truncate text-xs text-muted-foreground">{u.role || "—"}</p></div>
                        {ex.has(u.id)
                          ? <button onClick={() => void restoreForever(u)} className="flex shrink-0 items-center gap-1 rounded-lg border border-success px-2 py-1 text-xs font-bold text-success"><Undo2 className="h-3.5 w-3.5" /> إرجاع</button>
                          : <button onClick={() => void excludeForever(u)} className="flex shrink-0 items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-bold hover:border-destructive hover:text-destructive"><Ban className="h-3.5 w-3.5" /> استبعاد</button>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button onClick={() => startNew()} className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 font-bold text-primary-foreground"><Plus className="h-4 w-4" /> بند يدوي جديد</button>
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="mb-2 text-sm font-bold">بنود جاهزة <span className="text-xs font-normal text-muted-foreground">(⚡ تُرصد تلقائيًا من بيانات المنصة)</span></p>
              <div className="flex flex-wrap gap-2">{PRESETS.map((p) => <button key={p.key} onClick={() => startNew(p)} className="rounded-lg border border-border px-3 py-1.5 text-sm font-bold hover:border-primary hover:text-primary">{p.src ? "⚡ " : ""}{p.title}</button>)}</div>
            </div>
            {!list.length && <p className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">لا توجد بنود متابعة بعد</p>}
            {list.map((r) => {
              const s = deliveryStats(cellsOf(view(r)));
              const d = dueInfo(r.due_date);
              return (
                <div key={r.id} className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
                  <button onClick={() => { setOrig(r); setCur(withAll(view(r))); }} className="min-w-0 flex-1 text-right">
                    <h3 className="font-extrabold">{r.title}</h3>
                    <p className="text-xs text-muted-foreground">{hijri(r.followup_date)} · منجز {ad(s.done)} من {ad(s.total)} · {ad(s.pct)}٪</p>
                    {d && <p className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-xs font-bold ${DUE_CLS[d.state]}`}>⏰ آخر موعد للتسليم: {hijri(r.due_date!)} — {d.label}</p>}
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-success" style={{ width: `${s.pct}%` }} /></div>
                  </button>
                  <button onClick={() => void remove(r)} className="rounded-lg p-2 text-destructive hover:bg-destructive/10" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1fr_180px_180px]">
              <label className="text-sm font-bold">بند المتابعة
                <input value={cur.title} onChange={(e) => setCur({ ...cur, title: e.target.value })} placeholder="مثال: تسليم خطة المعلم الفصلية" className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 font-normal" />
              </label>
              <label className="text-sm font-bold">تاريخ المتابعة
                <input type="date" value={cur.followup_date} onChange={(e) => setCur({ ...cur, followup_date: e.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 font-normal" />
              </label>
              <label className="text-sm font-bold">آخر موعد للتسليم
                <input type="date" value={cur.due_date ?? ""} onChange={(e) => setCur({ ...cur, due_date: e.target.value })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 font-normal" />
                {(() => { const d = dueInfo(cur.due_date); return d ? <span className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-xs font-bold ${DUE_CLS[d.state]}`}>{d.label}</span> : <span className="mt-1 block text-xs font-normal text-muted-foreground">بدون موعد محدد — يُمنح فرصة مفتوحة</span>; })()}
              </label>
              <label className="text-sm font-bold sm:col-span-2">ملاحظات (اختياري)
                <textarea value={cur.notes} onChange={(e) => setCur({ ...cur, notes: e.target.value })} rows={2} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 font-normal" />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
              <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={!!cur.with_signature} onChange={(e) => setCur({ ...cur, with_signature: e.target.checked })} className="h-4 w-4 accent-primary" /> إضافة عمود «توقيع المعلم» في السجل المطبوع</label>
              {anySrc && <button onClick={() => void sync()} disabled={syncing} className="mr-auto flex items-center gap-2 rounded-lg bg-gold/15 px-3 py-1.5 text-sm font-bold text-gold disabled:opacity-60">{syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : "⚡"} رصد تلقائي من بيانات المنصة</button>}
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
              <span className="text-sm font-bold">إضافة بند كعمود:</span>
              <select value={PRESETS.some((p) => p.key === newCol) ? newCol : ""} onChange={(e) => setNewCol(e.target.value)} className="rounded-lg border border-input bg-background px-2 py-1.5 text-sm">
                <option value="">— بند جاهز —</option>
                {PRESETS.map((p) => <option key={p.key} value={p.key}>{p.src ? "⚡ " : ""}{p.title}</option>)}
              </select>
              <input value={PRESETS.some((p) => p.key === newCol) ? "" : newCol} onChange={(e) => setNewCol(e.target.value)} placeholder="أو اكتب بندًا يدويًا" className="min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-1.5 text-sm" />
              <button onClick={addCol} className="flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground"><Plus className="h-4 w-4" /> إضافة</button>
              {cols.length > 0 && <div className="flex w-full flex-wrap gap-2">{cols.map((c) => (
                <span key={c.key} className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-bold">{srcOf(c.preset) ? "⚡ " : ""}{c.title}
                  <select defaultValue="" onChange={(e) => { if (e.target.value) setColAll(c.key, e.target.value as St); e.target.value = ""; }} className="rounded border border-input bg-background text-xs"><option value="">تحديد الكل</option>{(Object.keys(ST) as St[]).map((s) => <option key={s} value={s}>{ST[s].label}</option>)}</select>
                  <button onClick={() => delCol(c.key)} className="text-destructive" aria-label="حذف العمود"><Trash2 className="h-3.5 w-3.5" /></button></span>
              ))}</div>}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[["الإجمالي", stats.total, "text-foreground"], ["تم الانتهاء", stats.finished, "text-success"], ["تم التسليم", stats.delivered, "text-primary"], ["المتبقي", stats.remaining, "text-destructive"], ["نسبة الإنجاز", `${ad(stats.pct)}٪`, "text-gold"]].map(([l, v, c]) => (
                <div key={l as string} className="rounded-xl border border-border bg-card p-3 text-center">
                  <div className={`text-2xl font-extrabold ${c as string}`}>{typeof v === "number" ? ad(v) : v}</div>
                  <div className="text-xs text-muted-foreground">{l}</div>
                </div>
              ))}
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-muted"><div className="h-full bg-success transition-all" style={{ width: `${stats.pct}%` }} /></div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold">تحديد الكل:</span>
              {(Object.keys(ST) as St[]).map((s) => <button key={s} onClick={() => setAll(s)} className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${ST[s].cls}`}>{ST[s].label}</button>)}
              <div className="relative mr-auto">
                <Search className="absolute right-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم" className="rounded-lg border border-input bg-background py-2 pl-3 pr-8 text-sm" />
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted"><tr><th className="p-2 w-10">م</th><th className="p-2 text-right">الاسم</th><th className="p-2 text-right max-sm:hidden">المسمى</th><th className="p-2 min-w-32">{cur.title || "الحالة"}</th>{cols.map((c) => <th key={c.key} className="p-2 min-w-32">{c.title}</th>)}</tr></thead>
                <tbody>{shown.map((e, i) => (
                  <tr key={e.user_id} className="border-t border-border">
                    <td className="p-2 text-center">{ad(i + 1)}</td>
                    <td className="p-2 font-bold"><div className="flex items-center gap-2"><button onClick={() => dropOne(e)} className="flex shrink-0 items-center gap-1 rounded-lg border border-destructive/40 bg-destructive/10 px-2 py-1 text-xs font-bold text-destructive hover:bg-destructive hover:text-destructive-foreground" aria-label={`حذف ${e.name} من هذا البند`} title="حذف من هذا البند"><X className="h-3.5 w-3.5" /> حذف</button><span>{e.name}</span></div></td>
                    <td className="p-2 text-muted-foreground max-sm:hidden">{e.role || "—"}</td>
                    <td className="p-2">
                      <select value={e.status} onChange={(ev) => setOne(e.user_id, ev.target.value as St)} className={`w-full rounded-lg border px-2 py-1.5 font-bold ${ST[e.status].cls}`}>
                        {(Object.keys(ST) as St[]).map((s) => <option key={s} value={s}>{ST[s].label}</option>)}
                      </select>
                    </td>
                    {cols.map((c) => { const v = e.cols?.[c.key] ?? "not"; return (
                      <td key={c.key} className="p-2"><select value={v} onChange={(ev) => setCell(e.user_id, c.key, ev.target.value as St)} className={`w-full rounded-lg border px-2 py-1.5 font-bold ${ST[v].cls}`}>{(Object.keys(ST) as St[]).map((s) => <option key={s} value={s}>{ST[s].label}</option>)}</select></td>
                    ); })}
                  </tr>
                ))}</tbody>
              </table>
            </div>

            {(cur.excluded ?? []).length > 0 && (
              <div className="rounded-xl border border-border bg-card p-3">
                <p className="mb-2 text-sm font-bold">مستثنيون من هذا البند <span className="text-xs font-normal text-muted-foreground">({ad((cur.excluded ?? []).length)})</span></p>
                <div className="flex flex-wrap gap-2">
                  {(cur.excluded ?? []).map((id) => {
                    const u = users.find((x) => x.id === id);
                    return (
                      <span key={id} className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2 py-1 text-xs font-bold">
                        {u?.name ?? "اسم غير معروف"}
                        <button onClick={() => restoreOne({ user_id: id, name: u?.name ?? "", role: u?.role ?? "", status: "not" })} className="flex items-center gap-1 text-primary hover:underline"><Undo2 className="h-3.5 w-3.5" /> إرجاع</button>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
            {ex.size > 0 && <p className="text-xs text-muted-foreground">🚫 {ad(ex.size)} اسمًا مستبعدًا من كل البنود — تُدار من صفحة البنود</p>}

            <div className="sticky bottom-3 flex flex-wrap gap-2">
              <button onClick={() => void save()} disabled={saving} className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 font-bold text-primary-foreground disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ</button>
              <button onClick={doPrint} className="flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-2.5 font-bold"><Printer className="h-4 w-4" /> طباعة / تصدير PDF</button>
            </div>
          </div>
        )}
    </div>
  );
}

function PrintDoc({ r }: { r: Rec }) {
  const s = deliveryStats(cellsOf(r));
  const pc = r.columns ?? [];
  const cell = "border border-foreground/60 p-1.5";
  return (
    <div dir="rtl" className="dl-print mx-auto max-w-[210mm] bg-background p-6 text-foreground">
      <style>{`@media print{@page{size:A4 ${pc.length > 2 ? "landscape" : "portrait"};margin:10mm}html,body{background:#fff!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.dl-print{padding:0!important;max-width:none!important}.dl-print tr{break-inside:avoid}}`}</style>
      <PrintHeader title="تقرير متابعة الإنجاز والتسليم" />
      <table className="mb-3 w-full border-collapse text-sm"><tbody>
        <tr><td className={`${cell} w-[20%] font-bold bg-muted`}>بند المتابعة</td><td className={cell} colSpan={3}>{r.title}</td></tr>
        <tr><td className={`${cell} font-bold bg-muted`}>تاريخ المتابعة</td><td className={cell} colSpan={3}>{hijri(r.followup_date)} الموافق {r.followup_date}</td></tr>
        {r.due_date && <tr><td className={`${cell} font-bold bg-muted`}>آخر موعد للتسليم</td><td className={cell} colSpan={3}>{hijri(r.due_date)} الموافق {r.due_date}</td></tr>}
        {r.notes && <tr><td className={`${cell} font-bold bg-muted`}>ملاحظات</td><td className={cell} colSpan={3}>{r.notes}</td></tr>}
      </tbody></table>
      <table className="mb-3 w-full border-collapse text-center text-sm"><thead><tr className="bg-muted">
        <th className={cell}>الإجمالي</th><th className={cell}>تم الانتهاء</th><th className={cell}>تم التسليم</th><th className={cell}>المنجز</th><th className={cell}>المتبقي</th><th className={cell}>نسبة الإنجاز</th>
      </tr></thead><tbody><tr className="font-bold">
        <td className={cell}>{ad(s.total)}</td><td className={cell}>{ad(s.finished)}</td><td className={cell}>{ad(s.delivered)}</td><td className={cell}>{ad(s.done)}</td><td className={cell}>{ad(s.remaining)}</td><td className={cell}>{ad(s.pct)}٪</td>
      </tr></tbody></table>
      <table className="w-full border-collapse text-sm"><thead><tr className="bg-muted"><th className={`${cell} w-10`}>م</th><th className={cell}>الاسم</th><th className={cell}>المسمى</th><th className={`${cell} w-28`}>{pc.length ? r.title : "الحالة"}</th>{pc.map((c) => <th key={c.key} className={`${cell} text-xs`}>{c.title}</th>)}{r.with_signature && <th className={`${cell} w-36`}>توقيع المعلم</th>}</tr></thead>
        <tbody>{r.entries.map((e, i) => <tr key={e.user_id} className={r.with_signature ? "h-9" : ""}><td className={`${cell} text-center`}>{ad(i + 1)}</td><td className={cell}>{e.name}</td><td className={cell}>{e.role || "—"}</td><td className={`${cell} text-center font-bold`}>{ST[e.status].label}</td>{pc.map((c) => <td key={c.key} className={`${cell} text-center text-xs font-bold`}>{ST[e.cols?.[c.key] ?? "not"].label}</td>)}{r.with_signature && <td className={cell} />}</tr>)}</tbody></table>
    </div>
  );
}
