import { ServiceTile } from "@/components/record-presentation";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, BarChart3, CheckCircle2, ClipboardCheck, Copy, FileText, GripVertical, ImagePlus, Loader2, Plus, Printer,
  RefreshCw, Save, Search, Share2, Sparkles, Trash2, Upload,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { printPage } from "@/lib/print";
import { hijri } from "@/lib/accountability";
import { PdfPages } from "@/components/pdf-pages";
import moeLogo from "@/assets/moe-official-logo.png";
import { Logo } from "@/components/school-logo";
import {
  analyze, CATEGORIES, previousRange, REPORT_TYPES, SOURCES, TEMPLATES,
  type Analysis, type Block, type Category, type SourceKey,
} from "@/lib/school-reports";
import { fetchBlock } from "@/lib/school-reports-data";

export const Route = createFileRoute("/_authenticated/reports-center")({
  head: () => ({
    meta: [
      { title: "مركز التقارير المدرسية الذكي | منصة السلطان المدرسية" },
      { name: "description", content: "إنشاء التقارير المدرسية الموثقة بالصور والشواهد والإحصاءات من بيانات المنصة." },
      { property: "og:title", content: "مركز التقارير المدرسية الذكي" },
      { property: "og:description", content: "تقارير رسمية للطلاب والمعلمين والبرامج والإدارة جاهزة للطباعة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportsCenterRoute,
});

type Item = { id: string; path: string; kind: "image" | "pdf"; name: string; caption: string; size: "s" | "m" | "l" };
type Gallery = { id: string; title: string; items: Item[] };
type Manual = { label: string; value: string };
type Rep = {
  id: string; owner_id?: string | undefined; title: string; category: Category; report_type: string; template: string;
  academic_year: string; semester: string; date_from: string | null; date_to: string | null;
  responsible: string; audience: string; purpose: string; sources: SourceKey[]; targets: string[];
  manual_rows: Manual[]; galleries: Gallery[]; recommendations: string; conclusion: string;
  status: string; shared: boolean; snapshot: { blocks: Block[]; analysis: Analysis } | null; updated_at?: string | undefined; created_at?: string | undefined;
};
type Teacher = { id: string; full_name: string };

const ad = (n: number | string) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
const uid = () => Math.random().toString(36).slice(2, 10);
const SEMS = ["الأول", "الثاني", "الثالث"];
const blank = (name: string): Rep => ({
  id: "", title: "", category: "admin", report_type: "", template: "royal", academic_year: "1448", semester: "الأول",
  date_from: null, date_to: null, responsible: name, audience: "", purpose: "", sources: [], targets: [],
  manual_rows: [], galleries: [], recommendations: "", conclusion: "", status: "draft", shared: false, snapshot: null,
});
const toRow = (r: Rep) => {
  const { id: _i, owner_id: _o, updated_at: _u, created_at: _c, ...rest } = r;
  return rest as never;
};

async function sha(file: File) {
  const buf = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

function ReportsCenterRoute() {
  const { isAdmin, user } = Route.useRouteContext();
  return <ReportsCenterPage isAdmin={isAdmin} userId={user.id} />;
}

/** Reports centre screen. `embedded` hides its own page header so it can open inside another section. */
export function ReportsCenterPage({ embedded = false, isAdmin, userId }: { embedded?: boolean; isAdmin: boolean; userId: string }) {
  const [list, setList] = useState<Rep[]>([]);
  const [loading, setLoading] = useState(true);
  const [cur, setCur] = useState<Rep | null>(null);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [myName, setMyName] = useState("");
  const [school, setSchool] = useState({ name: "", principal: "" });
  const [q, setQ] = useState(""); const [fy, setFy] = useState(""); const [fs, setFs] = useState(""); const [fc, setFc] = useState("");

  useEffect(() => {
    void (async () => {
      const [{ data: reps }, { data: ts }, { data: prof }, { data: sp }] = await Promise.all([
        supabase.from("school_reports").select("*").order("updated_at", { ascending: false }),
        supabase.from("teachers").select("id, full_name").order("full_name"),
        supabase.from("profiles").select("display_name").eq("user_id", userId).maybeSingle(),
        supabase.from("school_profile").select("school_name, print_school, principal_name").eq("id", 1).maybeSingle(),
      ]);
      setList((reps ?? []) as unknown as Rep[]);
      setTeachers((ts ?? []) as Teacher[]);
      setMyName(prof?.display_name ?? "");
      setSchool({ name: sp?.print_school || sp?.school_name || "", principal: sp?.principal_name || "" });
      setLoading(false);
    })();
  }, [userId]);

  const shown = useMemo(() => list.filter((r) =>
    (!fy || r.academic_year === fy) && (!fs || r.semester === fs) && (!fc || r.category === fc)
    && (!q.trim() || [r.title, r.responsible, r.report_type, r.date_from ?? "", r.created_at?.slice(0, 10) ?? ""].some((x) => x.includes(q.trim())))), [list, q, fy, fs, fc]);

  const upsertLocal = (r: Rep) => setList((l) => [r, ...l.filter((x) => x.id !== r.id)]);

  const copy = async (r: Rep) => {
    const { data, error } = await supabase.from("school_reports").insert({ ...(toRow({ ...r, title: `${r.title} (نسخة)`, status: "draft", shared: false, snapshot: null }) as object), owner_id: userId } as never).select().single();
    if (error) { toast.error("تعذر النسخ"); return; }
    upsertLocal(data as unknown as Rep); toast.success("تم إنشاء نسخة جديدة");
  };
  const remove = async (r: Rep) => {
    if (!confirm(`حذف التقرير «${r.title}»؟`)) return;
    const { error } = await supabase.from("school_reports").delete().eq("id", r.id);
    if (error) { toast.error("تعذر الحذف"); return; }
    setList((l) => l.filter((x) => x.id !== r.id));
  };

  if (cur) return <Editor init={cur} isAdmin={isAdmin} userId={userId} teachers={teachers} school={school} onBack={() => setCur(null)} onSaved={upsertLocal} />;

  const years = [...new Set(["1448", ...list.map((r) => r.academic_year)])];
  return (
    <div dir="rtl" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {!embedded && <div className="mb-6 flex items-center gap-3">
        <Link to="/dashboard" className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></Link>
        <div className="section-nav-glyph h-11 w-11"><FileText className="h-6 w-6" /></div>
        <div>
          <h1 className="text-2xl font-extrabold">مركز التقارير المدرسية الذكي</h1>
          <p className="text-xs text-muted-foreground">تقارير موثقة بالصور والشواهد والإحصاءات من بيانات المنصة الفعلية</p>
        </div>
      </div>}

      <div className="function-grid mb-4">
        {CATEGORIES.map((c) => (
          <ServiceTile asChild legacy key={c.id}><button key={c.id} onClick={() => setCur({ ...blank(myName), category: c.id })} className="section-nav-card flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-right transition hover:-translate-y-0.5 hover:border-primary">
            <Plus className="h-5 w-5 text-gold" />
            <div><div className="font-extrabold">{c.label}</div><div className="text-xs text-muted-foreground">{ad(REPORT_TYPES[c.id].length)} قالب تقرير</div></div>
          </button></ServiceTile>
        ))}
      </div>

      {isAdmin && <ServiceTile asChild legacy><Link to="/teacher-work/grading" search={{ tab: "report", teacher: "" }} className="section-nav-card mb-4 flex items-center gap-3 border border-border bg-card p-4"><ClipboardCheck className="h-6 w-6 text-primary" /><span className="font-bold">تقرير متابعة تصحيح الكتب والواجبات</span></Link></ServiceTile>}
      <ServiceTile asChild legacy><Link to="/reports-center/rebrand" className="section-nav-card mb-4 flex items-center gap-3 rounded-2xl border border-border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary">
        <div className="section-nav-glyph h-11 w-11"><Upload className="h-6 w-6" /></div>
        <div className="min-w-0 flex-1"><div className="font-extrabold">تغيير هوية التقرير</div><div className="text-xs text-muted-foreground">ارفع أي تقرير ليظهر كما هو بكليشة المنصة</div></div>
      </Link></ServiceTile>
      <ServiceTile asChild legacy><Link to="/reports-center/execution" className="section-nav-card mb-4 flex items-center gap-3 rounded-2xl border border-gold/60 bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary">
        <div className="section-nav-glyph h-11 w-11"><ClipboardCheck className="h-6 w-6" /></div>
        <div className="min-w-0 flex-1"><div className="font-extrabold">تقارير التنفيذ</div><div className="text-xs text-muted-foreground">تقارير تنفيذ الورش والدورات والبرامج والمبادرات والأنشطة موثقة بالصور خلال دقائق</div></div>
      </Link></ServiceTile>

      <div className="mb-4 flex flex-wrap gap-2 rounded-xl border border-border bg-card p-3">
        <div className="relative min-w-48 flex-1"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالعنوان أو التاريخ أو المسؤول" className="w-full rounded-lg border border-input bg-background py-2 pr-9 pl-3 text-sm" /></div>
        <select value={fy} onChange={(e) => setFy(e.target.value)} className="rounded-lg border border-input bg-background px-2 text-sm"><option value="">كل الأعوام</option>{years.map((y) => <option key={y} value={y}>{y}هـ</option>)}</select>
        <select value={fs} onChange={(e) => setFs(e.target.value)} className="rounded-lg border border-input bg-background px-2 text-sm"><option value="">كل الفصول</option>{SEMS.map((s) => <option key={s} value={s}>الفصل {s}</option>)}</select>
        <select value={fc} onChange={(e) => setFc(e.target.value)} className="rounded-lg border border-input bg-background px-2 text-sm"><option value="">كل التصنيفات</option>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      </div>

      {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        : !shown.length ? <p className="rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">لا توجد تقارير في الأرشيف بعد — اختر تصنيفًا بالأعلى لإنشاء تقرير</p>
        : <div className="grid gap-3 md:grid-cols-2">{shown.map((r) => {
          const mine = r.owner_id === userId || isAdmin;
          return (
            <div key={r.id} className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
              <button onClick={() => setCur(r)} className="min-w-0 flex-1 text-right">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-extrabold">{r.title || "تقرير بدون عنوان"}</h3>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.status === "approved" ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"}`}>{r.status === "approved" ? "معتمد" : "مسودة"}</span>
                  {r.shared && <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-bold text-gold">مشارك</span>}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{CATEGORIES.find((c) => c.id === r.category)?.label} · {r.report_type || "—"}</p>
                <p className="text-xs text-muted-foreground">{r.academic_year}هـ · الفصل {r.semester} · {r.responsible || "—"} · {r.updated_at ? hijri(r.updated_at.slice(0, 10)) : ""}</p>
              </button>
              {mine && <div className="flex flex-col gap-1">
                <button onClick={() => void copy(r)} className="rounded-lg p-2 hover:bg-muted" aria-label="نسخ" title="نسخ لتقرير جديد"><Copy className="h-4 w-4" /></button>
                <button onClick={() => void remove(r)} className="rounded-lg p-2 text-destructive hover:bg-destructive/10" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
              </div>}
            </div>
          );
        })}</div>}
    </div>
  );
}

function Editor({ init, isAdmin, userId, teachers, school, onBack, onSaved }: {
  init: Rep; isAdmin: boolean; userId: string; teachers: Teacher[]; school: { name: string; principal: string };
  onBack: () => void; onSaved: (r: Rep) => void;
}) {
  const [r, setR] = useState<Rep>(init);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [blocks, setBlocks] = useState<Block[] | null>(init.snapshot?.blocks ?? null);
  const [busy, setBusy] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [printing, setPrinting] = useState(false);
  const [preview, setPreview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const drag = useRef<{ g: string; i: number } | null>(null);
  const editable = (r.owner_id ? r.owner_id === userId : true) || isAdmin;
  const locked = r.status === "approved" && !isAdmin;

  const set = <K extends keyof Rep>(k: K, v: Rep[K]) => { setR((x) => ({ ...x, [k]: v })); setDirty(true); };

  const save = useCallback(async (rep: Rep, quiet = false) => {
    if (!editable || locked) return rep;
    setSaving(true);
    const res = rep.id
      ? await supabase.from("school_reports").update(toRow(rep)).eq("id", rep.id).select().single()
      : await supabase.from("school_reports").insert({ ...(toRow(rep) as object), owner_id: userId } as never).select().single();
    setSaving(false);
    if (res.error) { toast.error("تعذر الحفظ"); return rep; }
    const saved = res.data as unknown as Rep;
    setR((x) => ({ ...x, id: saved.id, owner_id: saved.owner_id, updated_at: saved.updated_at }));
    setDirty(false); onSaved(saved);
    if (!quiet) toast.success("تم الحفظ");
    return saved;
  }, [editable, locked, userId, onSaved]);

  // حفظ تلقائي
  useEffect(() => {
    if (!dirty || !r.title.trim()) return;
    const t = setTimeout(() => void save(r, true), 1800);
    return () => clearTimeout(t);
  }, [r, dirty, save]);

  // Read through current file permissions; never issue reusable signed links.
  useEffect(() => {
    const paths = [...new Set(r.galleries.flatMap((g) => g.items.map((i) => i.path)))];
    const localUrls: string[] = [];
    let active = true;
    setUrls({});
    void Promise.all(paths.map(async path => {
      const { data, error } = await supabase.storage.from("school-reports").download(path);
      if (!active || error || !data) return;
      const url = URL.createObjectURL(data);
      localUrls.push(url);
      setUrls(current => ({ ...current, [path]: url }));
    }));
    return () => { active = false; localUrls.forEach(url => URL.revokeObjectURL(url)); };
  }, [r.galleries]);

  const chooseType = (name: string) => {
    const t = REPORT_TYPES[r.category].find((x) => x.name === name);
    setR((x) => ({ ...x, report_type: name, title: x.title || name, sources: t ? t.sources : x.sources })); setDirty(true);
  };

  const generate = async () => {
    if (!r.sources.length) { toast.error("اختر مصدر بيانات واحدًا على الأقل"); return; }
    setBusy(true);
    try {
      const range = { from: r.date_from, to: r.date_to };
      const prev = r.date_from && r.date_to ? previousRange(r.date_from, r.date_to) : null;
      const out = await Promise.all(r.sources.map(async (k) => {
        const b = await fetchBlock(k, range, r.targets);
        if (prev) b.prevCount = (await fetchBlock(k, prev, r.targets)).count;
        return b;
      }));
      setBlocks(out);
      toast.success("تم تحليل البيانات المسجلة");
    } catch { toast.error("تعذر جلب البيانات"); }
    setBusy(false);
  };
  const analysis = useMemo(() => (blocks ? analyze(blocks) : null), [blocks]);

  const upload = async (gid: string, files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    const used = new Set(r.galleries.flatMap((g) => g.items.map((i) => i.path)));
    const added: Item[] = []; let dup = 0;
    for (const f of Array.from(files)) {
      const isPdf = f.type === "application/pdf";
      if (!isPdf && !f.type.startsWith("image/")) continue;
      const ext = isPdf ? "pdf" : (f.name.split(".").pop() || "jpg").toLowerCase();
      const path = `${userId}/${await sha(f)}.${ext}`;
      if (used.has(path)) { dup++; continue; }
      const { error } = await supabase.storage.from("school-reports").upload(path, f, { upsert: true, contentType: f.type });
      if (error) { toast.error(`تعذر رفع ${f.name}`); continue; }
      used.add(path);
      added.push({ id: uid(), path, kind: isPdf ? "pdf" : "image", name: f.name, caption: "", size: "m" });
    }
    setUploading(false);
    if (dup) toast.info(`تم تجاهل ${ad(dup)} ملف مكرر مُدرج مسبقًا في التقرير`);
    set("galleries", r.galleries.map((g) => g.id === gid ? { ...g, items: [...g.items, ...added] } : g));
  };
  const updItem = (gid: string, id: string, p: Partial<Item>) => set("galleries", r.galleries.map((g) => g.id === gid ? { ...g, items: g.items.map((i) => i.id === id ? { ...i, ...p } : i) } : g));
  const delItem = (gid: string, id: string) => set("galleries", r.galleries.map((g) => g.id === gid ? { ...g, items: g.items.filter((i) => i.id !== id) } : g));
  const replaceItem = async (gid: string, it: Item, f: File | undefined) => {
    if (!f) return;
    const path = `${userId}/${await sha(f)}.${f.type === "application/pdf" ? "pdf" : (f.name.split(".").pop() || "jpg").toLowerCase()}`;
    const { error } = await supabase.storage.from("school-reports").upload(path, f, { upsert: true, contentType: f.type });
    if (error) { toast.error("تعذر الاستبدال"); return; }
    updItem(gid, it.id, { path, name: f.name, kind: f.type === "application/pdf" ? "pdf" : "image" });
  };
  const onDrop = (gid: string, to: number) => {
    const d = drag.current; drag.current = null;
    if (!d || d.g !== gid || d.i === to) return;
    set("galleries", r.galleries.map((g) => {
      if (g.id !== gid) return g;
      const items = [...g.items]; const [m] = items.splice(d.i, 1); items.splice(to, 0, m!);
      return { ...g, items };
    }));
  };

  const approve = async () => {
    if (!blocks) { toast.error("ولّد التحليل أولًا ليُثبَّت في التقرير المعتمد"); return; }
    const next = { ...r, status: "approved", snapshot: { blocks, analysis: analyze(blocks) } };
    const saved = await save(next);
    if (saved.id) { setR({ ...next, id: saved.id }); await supabase.from("school_reports").update({ approved_at: new Date().toISOString() }).eq("id", saved.id); toast.success("تم اعتماد التقرير"); }
  };
  const unapprove = async () => { const next = { ...r, status: "draft", shared: false }; setR(next); await save(next); };
  const toggleShare = async () => { const next = { ...r, shared: !r.shared }; setR(next); await save(next, true); toast.success(next.shared ? "أصبح التقرير متاحًا لمنسوبي المدرسة" : "أُلغيت المشاركة"); };

  const doPrint = () => { setPrinting(true); setTimeout(() => { void printPage().finally(() => setPrinting(false)); }, 1200); };

  const doc = <ReportDoc r={r} blocks={blocks} analysis={analysis} urls={urls} school={school} teachers={teachers} />;
  if (printing) return doc;

  const inp = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60";
  const dis = !editable || locked;

  return (
    <div dir="rtl" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <button onClick={async () => { if (dirty && r.title.trim()) await save(r, true); onBack(); }} className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-extrabold">{r.title || "تقرير جديد"}</h1>
          <p className="text-xs text-muted-foreground">{saving ? "جارٍ الحفظ…" : dirty ? "تغييرات غير محفوظة (يُحفظ تلقائيًا)" : r.id ? "محفوظ" : "اكتب العنوان ليبدأ الحفظ التلقائي"} · {r.status === "approved" ? "معتمد" : "مسودة"}</p>
        </div>
        <button onClick={() => setPreview((p) => !p)} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-bold hover:border-primary"><FileText className="h-4 w-4" />{preview ? "العودة للتحرير" : "معاينة"}</button>
        <button onClick={doPrint} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-bold hover:border-primary"><Printer className="h-4 w-4" />طباعة / PDF</button>
        {!dis && <button onClick={() => void save(r)} disabled={!r.title.trim()} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50"><Save className="h-4 w-4" />حفظ</button>}
        {isAdmin && r.id && (r.status === "approved"
          ? <><button onClick={() => void toggleShare()} className="flex items-center gap-1.5 rounded-lg border border-gold px-3 py-2 text-sm font-bold text-gold"><Share2 className="h-4 w-4" />{r.shared ? "إلغاء المشاركة" : "مشاركة"}</button>
            <button onClick={() => void unapprove()} className="rounded-lg border border-border px-3 py-2 text-sm font-bold">إلغاء الاعتماد</button></>
          : <button onClick={() => void approve()} className="flex items-center gap-1.5 rounded-lg bg-success px-3 py-2 text-sm font-bold text-success-foreground"><CheckCircle2 className="h-4 w-4" />اعتماد</button>)}
      </div>

      {preview ? <div className="overflow-x-auto rounded-xl border border-border bg-muted/40 p-3">{doc}</div> : (
        <div className="space-y-5">
          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="mb-3 font-extrabold">بيانات التقرير</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-bold">التصنيف<select disabled={dis} value={r.category} onChange={(e) => set("category", e.target.value as Category)} className={inp}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
              <label className="text-xs font-bold">نوع التقرير<select disabled={dis} value={r.report_type} onChange={(e) => chooseType(e.target.value)} className={inp}><option value="">— اختر —</option>{REPORT_TYPES[r.category].map((t) => <option key={t.name}>{t.name}</option>)}</select></label>
              <label className="text-xs font-bold">عنوان التقرير<input disabled={dis} value={r.title} onChange={(e) => set("title", e.target.value)} className={inp} /></label>
              <label className="text-xs font-bold">العام الدراسي<input disabled={dis} value={r.academic_year} onChange={(e) => set("academic_year", e.target.value)} className={inp} /></label>
              <label className="text-xs font-bold">الفصل الدراسي<select disabled={dis} value={r.semester} onChange={(e) => set("semester", e.target.value)} className={inp}>{SEMS.map((s) => <option key={s}>{s}</option>)}</select></label>
              <label className="text-xs font-bold">قالب الإخراج<select disabled={dis} value={r.template} onChange={(e) => set("template", e.target.value)} className={inp}>{TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
              <label className="text-xs font-bold">من تاريخ<input disabled={dis} type="date" value={r.date_from ?? ""} onChange={(e) => set("date_from", e.target.value || null)} className={inp} /></label>
              <label className="text-xs font-bold">إلى تاريخ<input disabled={dis} type="date" value={r.date_to ?? ""} onChange={(e) => set("date_to", e.target.value || null)} className={inp} /></label>
              <label className="text-xs font-bold">المسؤول عن التقرير (المعد)<input disabled={dis} value={r.responsible} onChange={(e) => set("responsible", e.target.value)} className={inp} /></label>
              <label className="text-xs font-bold sm:col-span-2 lg:col-span-3">الفئة المستهدفة<input disabled={dis} value={r.audience} onChange={(e) => set("audience", e.target.value)} placeholder="مثال: طلاب الصف الرابع، جميع المعلمين…" className={inp} /></label>
              <label className="text-xs font-bold sm:col-span-2 lg:col-span-3">مقدمة وهدف التقرير<textarea disabled={dis} rows={3} value={r.purpose} onChange={(e) => set("purpose", e.target.value)} className={inp} /></label>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="mb-1 font-extrabold">البيانات المضمّنة (تُجلب تلقائيًا من أيقونات المنصة)</h2>
            <p className="mb-3 text-xs text-muted-foreground">تُعرض فقط البيانات المصرح لك بالاطلاع عليها.</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {SOURCES.map((s) => (
                <label key={s.key} className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm ${r.sources.includes(s.key) ? "border-primary bg-primary/5" : "border-border"}`}>
                  <input disabled={dis} type="checkbox" checked={r.sources.includes(s.key)} onChange={(e) => set("sources", e.target.checked ? [...r.sources, s.key] : r.sources.filter((x) => x !== s.key))} />
                  <span className="font-bold">{s.label}</span><span className="mr-auto text-[10px] text-muted-foreground">{s.from}</span>
                </label>
              ))}
            </div>
            <div className="mt-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-bold">المعلمون المشمولون
                <button disabled={dis} onClick={() => set("targets", [])} className={`rounded-full px-2.5 py-0.5 text-xs ${!r.targets.length ? "bg-primary text-primary-foreground" : "border border-border"}`}>الكل</button>
                <span className="text-xs font-normal text-muted-foreground">{r.targets.length ? `${ad(r.targets.length)} محدد` : "جميع المعلمين"}</span>
              </div>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                {teachers.map((t) => {
                  const on = r.targets.includes(t.id);
                  return <button key={t.id} disabled={dis} onClick={() => set("targets", on ? r.targets.filter((x) => x !== t.id) : [...r.targets, t.id])} className={`rounded-full px-2.5 py-1 text-xs ${on ? "bg-gold text-gold-foreground" : "border border-border hover:border-primary"}`}>{t.full_name}</button>;
                })}
              </div>
            </div>
            <button onClick={() => void generate()} disabled={busy} className="mt-4 flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 font-bold text-primary-foreground disabled:opacity-60">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : blocks ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}{blocks ? "تحديث التحليل والإحصاءات" : "تحليل البيانات وإنشاء الإحصاءات"}
            </button>
            {blocks && analysis && <div className="mt-4"><Stats blocks={blocks} analysis={analysis} /></div>}
          </section>

          <section className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between"><h2 className="font-extrabold">بيانات يدوية إضافية</h2>
              {!dis && <button onClick={() => set("manual_rows", [...r.manual_rows, { label: "", value: "" }])} className="flex items-center gap-1 text-sm font-bold text-primary"><Plus className="h-4 w-4" />إضافة</button>}</div>
            {!r.manual_rows.length && <p className="text-xs text-muted-foreground">أضف مؤشرات أو أرقامًا غير مسجلة في المنصة (مثل عدد المشاركين في مناسبة).</p>}
            {r.manual_rows.map((m, i) => (
              <div key={i} className="mb-2 flex gap-2">
                <input disabled={dis} value={m.label} placeholder="البند" onChange={(e) => set("manual_rows", r.manual_rows.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} className={inp} />
                <input disabled={dis} value={m.value} placeholder="القيمة" onChange={(e) => set("manual_rows", r.manual_rows.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} className={`${inp} max-w-40`} />
                {!dis && <button onClick={() => set("manual_rows", r.manual_rows.filter((_, j) => j !== i))} className="p-2 text-destructive"><Trash2 className="h-4 w-4" /></button>}
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between"><h2 className="font-extrabold">الصور والشواهد</h2>
              {!dis && <button onClick={() => set("galleries", [...r.galleries, { id: uid(), title: "", items: [] }])} className="flex items-center gap-1 text-sm font-bold text-primary"><ImagePlus className="h-4 w-4" />مجموعة صور جديدة</button>}</div>
            {!r.galleries.length && <p className="text-xs text-muted-foreground">أنشئ مجموعة بعنوان، ثم ارفع صورًا متعددة أو ملفات PDF. اسحب الصور لترتيبها.</p>}
            {uploading && <p className="mb-2 flex items-center gap-2 text-xs text-primary"><Loader2 className="h-3 w-3 animate-spin" />جارٍ الرفع…</p>}
            {r.galleries.map((g) => (
              <div key={g.id} className="mb-4 rounded-xl border border-border p-3">
                <div className="mb-2 flex gap-2">
                  <input disabled={dis} value={g.title} placeholder="عنوان مجموعة الصور" onChange={(e) => set("galleries", r.galleries.map((x) => x.id === g.id ? { ...x, title: e.target.value } : x))} className={inp} />
                  {!dis && <label className="flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-primary px-3 text-sm font-bold text-primary"><Upload className="h-4 w-4" />رفع<input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={(e) => { void upload(g.id, e.target.files); e.target.value = ""; }} /></label>}
                  {!dis && <button onClick={() => set("galleries", r.galleries.filter((x) => x.id !== g.id))} className="p-2 text-destructive" aria-label="حذف المجموعة"><Trash2 className="h-4 w-4" /></button>}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {g.items.map((it, i) => (
                    <div key={it.id} draggable={!dis} onDragStart={() => { drag.current = { g: g.id, i }; }} onDragOver={(e) => e.preventDefault()} onDrop={() => onDrop(g.id, i)} className="rounded-lg border border-border bg-background p-2">
                      <div className="mb-1 flex items-center gap-1 text-[10px] text-muted-foreground"><GripVertical className="h-3 w-3 cursor-grab" />{ad(i + 1)} · {it.name}</div>
                      {it.kind === "image"
                        ? (urls[it.path] ? <img src={urls[it.path]} alt={it.caption || it.name} className="h-36 w-full rounded object-contain bg-muted" /> : <div className="h-36 animate-pulse rounded bg-muted" />)
                        : <div className="flex h-36 items-center justify-center rounded bg-muted text-sm font-bold"><FileText className="ml-1 h-5 w-5" />ملف PDF</div>}
                      <input disabled={dis} value={it.caption} placeholder="تعليق أسفل الصورة" onChange={(e) => updItem(g.id, it.id, { caption: e.target.value })} className={`${inp} mt-1 py-1 text-xs`} />
                      <div className="mt-1 flex items-center gap-1">
                        <select disabled={dis} value={it.size} onChange={(e) => updItem(g.id, it.id, { size: e.target.value as Item["size"] })} className="rounded border border-input bg-background px-1 text-xs"><option value="s">صغير</option><option value="m">متوسط</option><option value="l">كامل العرض</option></select>
                        {!dis && <><button onClick={() => i > 0 && onDropMove(g.id, i, i - 1)} className="rounded border border-border px-1.5 text-xs">↑</button><button onClick={() => i < g.items.length - 1 && onDropMove(g.id, i, i + 1)} className="rounded border border-border px-1.5 text-xs">↓</button>
                          <label className="mr-auto cursor-pointer rounded border border-border px-1.5 text-xs">استبدال<input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => void replaceItem(g.id, it, e.target.files?.[0])} /></label>
                          <button onClick={() => delItem(g.id, it.id)} className="p-1 text-destructive" aria-label="حذف"><Trash2 className="h-3.5 w-3.5" /></button></>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="mb-3 font-extrabold">التوصيات والنتائج النهائية</h2>
            {analysis && !dis && analysis.recommendations.length > 0 && !r.recommendations.trim() && (
              <button onClick={() => set("recommendations", analysis.recommendations.map((x) => `- ${x}`).join("\n"))} className="mb-2 flex items-center gap-1 text-xs font-bold text-primary"><Sparkles className="h-3.5 w-3.5" />إدراج التوصيات المقترحة من التحليل (للمراجعة)</button>
            )}
            <label className="text-xs font-bold">التوصيات<textarea disabled={dis} rows={4} value={r.recommendations} onChange={(e) => set("recommendations", e.target.value)} className={inp} /></label>
            <label className="mt-2 block text-xs font-bold">النتائج النهائية والخاتمة<textarea disabled={dis} rows={3} value={r.conclusion} onChange={(e) => set("conclusion", e.target.value)} className={inp} /></label>
          </section>
        </div>
      )}
    </div>
  );

  function onDropMove(gid: string, from: number, to: number) { drag.current = { g: gid, i: from }; onDrop(gid, to); }
}

function Bars({ data }: { data: { label: string; value: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="space-y-1">
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-2 text-xs">
          <span className="w-32 shrink-0 truncate">{d.label}</span>
          <div className="h-3 flex-1 overflow-hidden rounded bg-muted"><div className="rep-bar h-full rounded bg-primary" style={{ width: `${(d.value / max) * 100}%` }} /></div>
          <span className="w-10 text-left font-bold">{ad(d.value)}</span>
        </div>
      ))}
    </div>
  );
}

function Stats({ blocks, analysis }: { blocks: Block[]; analysis: Analysis }) {
  return (
    <div className="space-y-3">
      {analysis.warnings.length > 0 && <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">{analysis.warnings.map((w) => <p key={w}>⚠ {w}</p>)}</div>}
      <div className="grid gap-3 md:grid-cols-2">
        {blocks.filter((b) => b.count > 0).map((b) => (
          <div key={b.key} className="rounded-xl border border-border p-3">
            <h3 className="mb-2 flex items-center gap-1 text-sm font-extrabold"><BarChart3 className="h-4 w-4 text-gold" />{b.title}</h3>
            <div className="mb-2 flex flex-wrap gap-2">{b.metrics.map((m) => <div key={m.label} className="rounded-lg bg-muted px-2 py-1 text-xs"><b>{ad(m.value)}{m.unit ?? ""}</b> {m.label}</div>)}</div>
            {b.chart.length > 0 && <Bars data={b.chart} />}
          </div>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-3 text-xs">
        <List title="جوانب القوة" items={analysis.strengths} />
        <List title="جوانب التحسين" items={analysis.improvements} />
        <List title="مقارنة بالفترة السابقة" items={analysis.comparisons} empty="حدد تاريخ البداية والنهاية لتظهر المقارنة" />
      </div>
    </div>
  );
}
function List({ title, items, empty = "لا يوجد" }: { title: string; items: string[]; empty?: string }) {
  return <div className="rounded-xl border border-border p-3"><h4 className="mb-1 font-extrabold">{title}</h4>{items.length ? <ul className="list-disc space-y-0.5 pr-4">{items.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-muted-foreground">{empty}</p>}</div>;
}

const THEMES: Record<string, { a: string; b: string; bg: string }> = {
  royal: { a: "var(--royal-700)", b: "var(--accent-gold)", bg: "var(--royal-100)" },
  classic: { a: "var(--royal-700)", b: "var(--print-rule)", bg: "var(--royal-100)" },
  green: { a: "var(--success)", b: "var(--success)", bg: "var(--royal-100)" },
  minimal: { a: "var(--royal-700)", b: "var(--royal-500)", bg: "var(--print-paper)" },
};

function ReportDoc({ r, blocks, analysis, urls, school, teachers }: {
  r: Rep; blocks: Block[] | null; analysis: Analysis | null; urls: Record<string, string>;
  school: { name: string; principal: string }; teachers: Teacher[];
}) {
  const th = THEMES[r.template] ?? THEMES["royal"]!;
  const today = new Date().toISOString().slice(0, 10);
  const tnames = r.targets.map((id) => teachers.find((t) => t.id === id)?.full_name).filter(Boolean);
  const w = { s: "32%", m: "48%", l: "100%" } as const;
  const shownBlocks = (blocks ?? []).filter((b) => b.count > 0);
  return (
    <div className="rep-doc" dir="rtl">
      <style>{`
        .rep-doc{font-family:inherit;color:var(--royal-700);background:var(--print-paper);-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .rep-page{width:210mm;min-height:297mm;padding:16mm 15mm 20mm;margin:0 auto 8mm;background:var(--print-paper);box-sizing:border-box;position:relative;box-shadow:0 1px 6px color-mix(in srgb,var(--print-ink) 8%,transparent)}
        .rep-cover{display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center;background:${th.bg};border:3px double ${th.b}}
        .rep-h2{color:${th.a};font-size:13pt;font-weight:800;border-bottom:2px solid ${th.b};padding-bottom:3px;margin:12px 0 8px;break-after:avoid}
        .rep-doc table{width:100%;border-collapse:collapse;font-size:9.5pt;margin:4px 0 8px}
        .rep-doc th{background:${th.a};color:var(--print-paper);padding:4px;border:1px solid ${th.a}}
        .rep-doc td{border:1px solid var(--royal-500);padding:4px;text-align:center}
        .rep-kpis{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}
        .rep-kpi{border:1px solid ${th.b};border-radius:6px;padding:4px 8px;font-size:9pt}
        .rep-kpi b{color:${th.a};font-size:11pt}
        .rep-doc .rep-bar{background:${th.a} !important}
        .rep-fig{display:inline-block;vertical-align:top;margin:0 0.6% 8px;break-inside:avoid;text-align:center}
        .rep-fig img{width:100%;max-height:120mm;object-fit:contain;border:1px solid var(--royal-500);border-radius:4px}
        .rep-fig figcaption{font-size:8.5pt;color:var(--royal-700);margin-top:2px}
        .rep-block{break-inside:avoid;margin-bottom:8px}
        .rep-sign{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:24px;font-size:10.5pt;text-align:center;break-inside:avoid}
        .rep-foot{position:absolute;bottom:8mm;left:15mm;right:15mm;display:flex;justify-content:space-between;font-size:8pt;color:var(--print-rule);border-top:1px solid ${th.b};padding-top:3px}
        @media print{
          @page{size:A4 portrait;margin:0 0 9mm 0;@bottom-center{content:"صفحة " counter(page);font-size:8pt;color:var(--print-rule)}}
          body *{visibility:hidden}
          .rep-doc,.rep-doc *{visibility:visible}
          .rep-doc{position:absolute;inset:0 auto auto 0;width:100%}
          .rep-page{box-shadow:none;margin:0;page-break-after:always;min-height:auto}
          .rep-cover{min-height:286mm}
          .rep-foot{position:static;margin-top:16px}
        }
      `}</style>

      <section className="rep-page rep-cover">
        <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center" }}>
          <img src={moeLogo} alt="وزارة التعليم" style={{ height: 80 }} />
          <Logo print className="h-20 w-44" />
        </div>
        <div>
          <div style={{ fontSize: "14pt", fontWeight: 700, color: th.a }}>{school.name}</div>
          <div style={{ width: 120, height: 3, background: th.b, margin: "18px auto" }} />
          <h1 style={{ fontSize: "26pt", fontWeight: 900, color: th.a, lineHeight: 1.4 }}>{r.title || "تقرير"}</h1>
          {r.report_type && r.report_type !== r.title && <p style={{ fontSize: "12pt", color: "var(--royal-700)" }}>{r.report_type}</p>}
          <p style={{ fontSize: "13pt", marginTop: 16 }}>الفصل الدراسي {r.semester} — العام الدراسي {r.academic_year}هـ</p>
          {(r.date_from || r.date_to) && <p style={{ fontSize: "10.5pt", color: "var(--royal-700)" }}>الفترة: {r.date_from ? hijri(r.date_from) : "—"} إلى {r.date_to ? hijri(r.date_to) : "—"}</p>}
        </div>
        <div style={{ fontSize: "10.5pt" }}>
          <p>إعداد: {r.responsible || "—"}</p>
          <p>تاريخ الإعداد: {hijri(today)} — {today}</p>
        </div>
      </section>

      <section className="rep-page" data-school-stamp-target>
        {r.purpose && <><h2 className="rep-h2">مقدمة وهدف التقرير</h2><p style={{ whiteSpace: "pre-wrap", fontSize: "10.5pt", lineHeight: 1.9 }}>{r.purpose}</p></>}
        {(r.audience || tnames.length > 0) && <p style={{ fontSize: "10pt" }}><b>الفئة المستهدفة:</b> {r.audience || "—"}{tnames.length ? ` — المعلمون: ${tnames.join("، ")}` : ""}</p>}

        {shownBlocks.length > 0 && <h2 className="rep-h2">البيانات والمؤشرات</h2>}
        {shownBlocks.map((b) => (
          <div key={b.key} className="rep-block">
            <h3 style={{ fontWeight: 800, fontSize: "11pt", color: th.a, margin: "6px 0 4px" }}>{b.title}</h3>
            <div className="rep-kpis">{b.metrics.map((m) => <span key={m.label} className="rep-kpi"><b>{ad(m.value)}{m.unit ?? ""}</b> {m.label}</span>)}</div>
            {b.table && b.table.rows.length > 0 && <table><thead><tr>{b.table.head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{b.table.rows.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{typeof c === "number" ? ad(c) : c}</td>)}</tr>)}</tbody></table>}
            {b.chart.length > 0 && !b.table && <Bars data={b.chart} />}
          </div>
        ))}
        {analysis && analysis.warnings.length > 0 && <p style={{ fontSize: "9pt", color: "var(--accent-gold)" }}>{analysis.warnings.join(" ")}</p>}
        {!blocks && !r.manual_rows.length && <p style={{ fontSize: "9.5pt", color: "var(--accent-gold)" }}>لم يُولَّد التحليل بعد، لذا لا تظهر أرقام في التقرير.</p>}

        {r.manual_rows.filter((m) => m.label).length > 0 && <>
          <h2 className="rep-h2">بيانات إضافية</h2>
          <table><thead><tr><th>البند</th><th>القيمة</th></tr></thead><tbody>{r.manual_rows.filter((m) => m.label).map((m, i) => <tr key={i}><td>{m.label}</td><td>{m.value}</td></tr>)}</tbody></table>
        </>}

        {analysis && (analysis.strengths.length + analysis.improvements.length + analysis.comparisons.length) > 0 && <>
          <h2 className="rep-h2">التحليل</h2>
          {analysis.strengths.length > 0 && <div className="rep-block"><b>جوانب القوة:</b><ul style={{ paddingRight: 18, listStyle: "disc", fontSize: "10pt" }}>{analysis.strengths.map((x) => <li key={x}>{x}</li>)}</ul></div>}
          {analysis.improvements.length > 0 && <div className="rep-block"><b>جوانب التحسين:</b><ul style={{ paddingRight: 18, listStyle: "disc", fontSize: "10pt" }}>{analysis.improvements.map((x) => <li key={x}>{x}</li>)}</ul></div>}
          {analysis.comparisons.length > 0 && <div className="rep-block"><b>المقارنة بالفترة السابقة:</b><ul style={{ paddingRight: 18, listStyle: "disc", fontSize: "10pt" }}>{analysis.comparisons.map((x) => <li key={x}>{x}</li>)}</ul></div>}
        </>}

        {r.galleries.filter((g) => g.items.length).map((g) => (
          <div key={g.id}>
            <h2 className="rep-h2">{g.title || "الصور والشواهد"}</h2>
            {g.items.map((it) => it.kind === "image"
              ? <figure key={it.id} className="rep-fig" style={{ width: w[it.size] }}>{urls[it.path] && <img src={urls[it.path]} alt={it.caption || it.name} />}{it.caption && <figcaption>{it.caption}</figcaption>}</figure>
              : <div key={it.id} className="rep-block">{urls[it.path] && <PdfPages url={urls[it.path]!} title={it.caption || it.name} />}{it.caption && <p style={{ fontSize: "8.5pt", textAlign: "center" }}>{it.caption}</p>}</div>)}
          </div>
        ))}

        {r.recommendations.trim() && <><h2 className="rep-h2">التوصيات</h2><p style={{ whiteSpace: "pre-wrap", fontSize: "10.5pt", lineHeight: 1.9 }}>{r.recommendations}</p></>}
        {r.conclusion.trim() && <><h2 className="rep-h2">النتائج النهائية</h2><p style={{ whiteSpace: "pre-wrap", fontSize: "10.5pt", lineHeight: 1.9 }}>{r.conclusion}</p></>}

        <div className="rep-sign">
          <div><p>معد التقرير</p><p style={{ fontWeight: 800, marginTop: 6 }}>{r.responsible || "................"}</p><p style={{ marginTop: 18 }}>التوقيع: ................</p></div>
          <div><p>يعتمد، مدير المدرسة</p><p style={{ fontWeight: 800, marginTop: 6 }}>{school.principal || "................"}</p><p style={{ marginTop: 18 }}>التوقيع: ................{r.status === "approved" ? " (معتمد)" : ""}</p></div>
        </div>
        <div className="rep-foot"><span>{school.name}</span><span>العام الدراسي {r.academic_year}هـ</span></div>
      </section>
    </div>
  );
}
