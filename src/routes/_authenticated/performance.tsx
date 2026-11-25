import { ServiceTile } from "@/components/record-presentation";
import { compressImage as compress, MAX_UPLOAD } from "@/lib/compress-image";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Eye, FileText, Loader2, Lock, Pencil, Plus, Printer, Sparkles, Trash2, Upload, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { pdfToImages } from "@/lib/schedule-utils";
import { safePrint } from "@/lib/print";
import { extractPerfItems, generateVision, type PerfItem } from "@/lib/performance-ai.functions";
import { PerformancePortfolio } from "@/components/performance-portfolio";
import { noticeLine, type PerfNotice } from "@/lib/perf-notices";
import { PerformanceReports } from "@/components/performance-reports";
import { Button } from "@/components/ui/button";
import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { deleteOwnEvidence } from "@/lib/evidence-deletion.functions";
import { evidenceDeletionInput } from "@/lib/evidence-deletion";
import { Celebration, GoldRing, Leaderboard, LevelCard } from "@/components/perf-celebrate";
import { type CelebrationKind, celebrationFor, computeProgress, lineFor, levelFor, nearestItem } from "@/lib/perf-progress";
import { canManagePerformanceTools } from "@/lib/performance-access.functions";
import { performanceCategories } from "@/lib/performance-access";
import { EvidenceThumbnail } from "@/components/evidence-thumbnail";

export const Route = createFileRoute("/_authenticated/performance")({
  head: () => ({
    meta: [
      { title: "شواهد الأداء والتقارير | منصة السلطان المدرسية" },
      { name: "description", content: "السيرة وشواهد الأداء والتقارير العربية مع تنظيم البنود وفهرس وطباعة وتصدير PDF." },
      { property: "og:title", content: "شواهد الأداء والتقارير | منصة السلطان المدرسية" },
      { property: "og:description", content: "شواهد الأداء والتقارير والبنود والشواهد المحفوظة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PerformancePage,
});

const CATS = [
  { key: "principal", label: "شواهد أداء مدير المدرسة" },
  { key: "deputy", label: "شواهد أداء وكيل المدرسة" },
  { key: "counselor", label: "شواهد أداء الموجه الطلابي" },
  { key: "activity", label: "شواهد أداء رائد النشاط" },
  { key: "teacher", label: "شواهد أداء المعلم" },
] as const;
type Cat = (typeof CATS)[number]["key"];
const MAX = 10;
const CV_FIELDS = [
  ["national_id", "السجل المدني"], ["qualification", "نوع المؤهل"], ["specialization", "التخصص"], ["subjects", "مادة التدريس"],
  ["hire_date", "تاريخ التعيين"], ["service", "مدة الخدمة"], ["rank", "الرتبة المهنية"], ["vision", "الرؤية المهنية"], ["experience", "الخبرات العملية"], ["courses", "الدورات التدريبية"],
] as const;
type Course = { name: string; provider: string; date: string; hours: string };
type CV = { display_name: string; school_name: string; national_id: string; qualification: string; specialization: string; subjects: string[]; hire_date: string; show_service: boolean; rank: string; vision: string; experience: string; courses: Course[] };
const EMPTY_CV: CV = { display_name: "", school_name: "", national_id: "", qualification: "", specialization: "", subjects: [], hire_date: "", show_service: true, rank: "", vision: "", experience: "", courses: [] };
const SUBJECTS = ["القرآن الكريم", "الدراسات الإسلامية", "اللغة العربية", "الرياضيات", "العلوم", "اللغة الإنجليزية", "الدراسات الاجتماعية", "المهارات الرقمية", "التربية الفنية", "التربية البدنية", "المهارات الحياتية", "التفكير الناقد"];
const lastOf = new Map<string, string>();
type Person = { uid: string; name: string; role: string; cat: Cat; spec: string; count: number; pct?: number };
type Ev = { id: string; item_no: string; path: string; name: string; mime: string };

function detectCat(position: string): Cat | null {
  if (/مدير/.test(position)) return "principal";
  if (/وكيل/.test(position)) return "deputy";
  if (/موجه|مرشد/.test(position)) return "counselor";
  if (/رائد/.test(position)) return "activity";
  return null;
}
function serviceText(d: string) {
  if (!d) return "";
  const a = new Date(`${d}T00:00:00`), n = new Date();
  if (Number.isNaN(a.getTime()) || a.getFullYear() < 1950 || a > n) return "";
  let y = n.getFullYear() - a.getFullYear(), m = n.getMonth() - a.getMonth(), dd = n.getDate() - a.getDate();
  if (dd < 0) { m--; dd += new Date(n.getFullYear(), n.getMonth(), 0).getDate(); }
  if (m < 0) { y--; m += 12; }
  const num = (v: number) => v.toLocaleString("ar-SA", { useGrouping: false });
  const parts: string[] = [];
  if (y) parts.push(y === 1 ? "سنة" : y === 2 ? "سنتان" : `${num(y)} ${y <= 10 ? "سنوات" : "سنة"}`);
  if (m) parts.push(m === 1 ? "شهر" : m === 2 ? "شهران" : `${num(m)} ${m <= 10 ? "أشهر" : "شهرًا"}`);
  if (dd && !y) parts.push(dd === 1 ? "يوم" : dd === 2 ? "يومان" : `${num(dd)} ${dd <= 10 ? "أيام" : "يومًا"}`);
  return parts.length ? parts.join(" و") : "أقل من يوم";
}
const log = (action: string, detail: string) => { void supabase.from("perf_log").insert({ action, detail }); };

function PerformancePage() {
  const { isAdmin, user } = Route.useRouteContext();
  const [name, setName] = useState("");
  const [performanceName, setPerformanceName] = useState("");
  const [nameOptions, setNameOptions] = useState<string[]>([]);
  const [myCats, setMyCats] = useState<Cat[]>([]);
  const myCat: Cat | null = myCats[0] ?? null;
  const [baseSpec, setBaseSpec] = useState("");
  const [open, setOpen] = useState<Cat | "reports" | null>(null);
  const [tab, setTab] = useState<"cv" | "ev" | "portfolio" | "reports">("cv");
  const [hidden, setHidden] = useState<string[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [viewing, setViewing] = useState<Person | null>(null);
  const [q, setQ] = useState("");
  const [canTools, setCanTools] = useState(false);
  const fetchTools = useServerFn(canManagePerformanceTools);
  useEffect(() => { void fetchTools().then(setCanTools).catch(() => setCanTools(false)); }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("autoprint") !== "portfolio") return;
    const requestedCat = params.get("portfolioCat");
    if (!CATS.some((category) => category.key === requestedCat)) return;
    const cat = requestedCat as Cat;
    const requestedUid = params.get("portfolioUid");
    setOpen(cat); setTab("portfolio");
    if (isAdmin && requestedUid && requestedUid !== user.id) {
      setViewing({ uid: requestedUid, name: params.get("portfolioName") || "—", role: params.get("portfolioRole") || "منسوب", cat, spec: "", count: 0 });
    }
  }, [isAdmin, user.id]);

  useEffect(() => {
    if (!isAdmin) return;
    void (async () => {
      const [t, s, p, e] = await Promise.all([
        supabase.from("teachers").select("full_name, specialization, user_id"),
        supabase.from("staff").select("full_name, position, user_id"),
        supabase.from("profiles").select("display_name"),
        supabase.from("perf_evidence").select("user_id, item_no, category, created_at").in("category", CATS.map(c => c.key)),
      ]);
      const tpls = await supabase.from("perf_templates").select("category, items").in("category", CATS.map(c => c.key));
      const tplItems = new Map((tpls.data ?? []).map((t) => [t.category, ((t.items as { no: string }[] | null) ?? []).map((i) => i.no)]));
      lastOf.clear(); for (const r of (e.data ?? []) as { user_id: string; created_at: string }[]) { const v = lastOf.get(r.user_id); if (!v || r.created_at > v) lastOf.set(r.user_id, r.created_at); }
      const pctOf = (uid: string, c: Cat) => computeProgress(tplItems.get(c) ?? [], (e.data ?? []).filter((r) => r.user_id === uid && r.category === c).map((r) => r.item_no)).pct;
      const cnt = new Map<string, Set<string>>();
      for (const r of e.data ?? []) { const k = r.user_id; if (!cnt.has(k)) cnt.set(k, new Set()); cnt.get(k)!.add(`${r.category}/${r.item_no}`); }
      const map = new Map<string, Person>();
      setNameOptions([...new Set([
        ...(t.data ?? []).map((r) => r.full_name),
        ...(s.data ?? []).map((r) => r.full_name),
        ...(p.data ?? []).map((r) => r.display_name),
      ].filter((value): value is string => Boolean(value?.trim())))].sort((a, b) => a.localeCompare(b, "ar")));
      for (const r of t.data ?? []) if (r.user_id && r.user_id !== user.id) map.set(r.user_id, { uid: r.user_id, name: r.full_name, role: "معلم", cat: "teacher", spec: r.specialization ?? "", count: cnt.get(r.user_id)?.size ?? 0, pct: Math.max(...CATS.map((x) => pctOf(r.user_id!, x.key as Cat))) });
      for (const r of s.data ?? []) if (r.user_id && r.user_id !== user.id) {
        const c = detectCat(r.position ?? "") ?? "teacher"; const prev = map.get(r.user_id); const role = r.position || "إداري";
        const staffPct = Math.max(...CATS.map((x) => pctOf(r.user_id!, x.key as Cat))); const usePrev = !!prev && (prev.pct ?? 0) > staffPct;
        map.set(r.user_id, { uid: r.user_id, name: r.full_name, role: prev ? `${role} · ${prev.role}` : role, cat: usePrev ? prev!.cat : c, spec: prev?.spec ?? "", count: cnt.get(r.user_id)?.size ?? 0, pct: usePrev ? (prev!.pct ?? 0) : staffPct });
      }
      setPeople([...map.values()].sort((a, b) => a.name.localeCompare(b.name, "ar")));
    })();
  }, [isAdmin, user.id]);

  useEffect(() => {
    void (async () => {
      const [t, s, p, h, saved] = await Promise.all([
        supabase.from("teachers").select("full_name, specialization").eq("user_id", user.id).maybeSingle(),
        supabase.from("staff").select("full_name, position").eq("user_id", user.id).maybeSingle(),
        supabase.from("profiles").select("display_name, job_title").eq("user_id", user.id).maybeSingle(),
        supabase.from("perf_templates").select("items").eq("category", "__cv").maybeSingle(),
        supabase.from("perf_cv").select("data").eq("user_id", user.id).maybeSingle(),
      ]);
      setHidden(((h.data?.items as string[]) ?? []));
      const baseName = t.data?.full_name || s.data?.full_name || p.data?.display_name || "";
      const savedCv = (saved.data?.data as Partial<CV> | undefined);
      setName(baseName);
      setPerformanceName(savedCv && Object.prototype.hasOwnProperty.call(savedCv, "display_name") ? savedCv.display_name ?? "" : baseName);
      if (!isAdmin && baseName) setNameOptions([baseName]);
      setBaseSpec(t.data?.specialization ?? "");
      const cats = performanceCategories(Boolean(t.data), s.data?.position ?? "", p.data?.job_title ?? "");
      if (!cats.length && isAdmin) cats.push("deputy");
      setMyCats(cats);
    })();
  }, [user.id, isAdmin]);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <button onClick={() => (open ? (setOpen(null), setViewing(null)) : history.back())} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button>
          <div className="truncate text-sm text-muted-foreground"><Link to="/dashboard">الرئيسية</Link> <span className="mx-1">/</span> <span className="font-medium text-foreground">شواهد الأداء والتقارير</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 pb-16 pt-8 sm:px-8">
        {!open ? (
          <>
            <h1 className="ds-rise font-display text-3xl sm:text-4xl">شواهد الأداء والتقارير</h1>
            <p className="mt-2 text-sm text-muted-foreground">السيرة الذاتية ← اختيار الشاهد ← البنود ← رفع الشواهد ← مراجعة</p>
            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {canTools && <><ServiceTile asChild legacy><Button variant="ghost" className="section-nav-card ds-rise h-auto whitespace-normal text-right" onClick={() => { setViewing(null); setOpen("reports"); }}><span className="section-nav-glyph"><FileText className="h-7 w-7" /></span><span className="font-display text-lg font-extrabold">التقارير</span></Button></ServiceTile>
              <ServiceTile asChild legacy><Link to="/performance/impact" className="section-nav-card section-nav-featured ds-rise text-right"><span className="section-nav-glyph"><FileText className="h-7 w-7" /></span><span className="font-display text-lg font-extrabold">أداة قياس الأثر</span></Link></ServiceTile>
              <ServiceTile asChild legacy><Link to="/performance/nafes" className="section-nav-card ds-rise text-right"><span className="section-nav-glyph"><FileText className="h-7 w-7" /></span><span className="font-display text-lg font-extrabold">شواهد نافس</span></Link></ServiceTile>
              </>}
              {CATS.filter((c) => isAdmin || myCats.includes(c.key)).map((c) => {
                const mine = myCats.includes(c.key);
                const allowed = isAdmin || mine;
                return (
                  <ServiceTile asChild legacy key={c.key}><button key={c.key} disabled={!allowed} onClick={() => { setOpen(c.key); setTab("cv"); }}
                    className={`section-nav-card ds-rise text-right ${mine ? "section-nav-featured" : ""} ${allowed ? "" : "cursor-not-allowed opacity-50"}`}>
                    <span className="section-nav-glyph"><FileText className="h-7 w-7" /></span>
                    <div className="font-display text-lg font-extrabold">{c.label}</div>
                    {!allowed ? <Lock className="h-4 w-4 shrink-0 text-muted-foreground" />   : mine ? <span className="shrink-0 rounded-full bg-gold/15 px-2 py-0.5 text-[11px] text-gold">ملفك</span> : null}
                  </button></ServiceTile>
                );
              })}
            </div>
            {isAdmin && (
              <section className="mt-10">
                <h2 className="font-display text-xl">ملفات المنسوبين <span className="text-xs font-normal text-muted-foreground">(عرض فقط — للمشرف)</span></h2>
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم" className="mt-3 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm sm:max-w-xs" />
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {people.filter((p) => !q.trim() || p.name.includes(q.trim())).map((p) => (
                    <button key={p.uid} onClick={() => { setViewing(p); setOpen(p.cat); setTab("ev"); }} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-right transition hover:-translate-y-0.5 hover:border-gold">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Eye className="h-5 w-5" /></span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="block truncate text-xs text-muted-foreground">{p.role}</span></span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] ${p.count ? "bg-gold/15 text-gold" : "bg-muted text-muted-foreground"}`}>{p.count ? `${p.count.toLocaleString("ar-SA", { useGrouping: false })} بند` : "لا شواهد"}</span>
                    </button>
                  ))}
                </div>
                {people.length === 0 && <p className="mt-4 text-sm text-muted-foreground">لا توجد حسابات مفعّلة للمنسوبين بعد.</p>}
                <Leaderboard rows={people.map((p) => ({ uid: p.uid, name: p.name, role: p.role, pct: p.pct ?? 0, count: p.count, last: lastOf.get(p.uid) }))} onOpen={(uid) => { const p = people.find((x) => x.uid === uid); if (p) { setViewing(p); setOpen(p.cat); setTab("ev"); } }} />
              </section>
            )}
            {myCat === null && !isAdmin && <p className="mt-6 text-sm text-muted-foreground">لم تُحدَّد فئتك بعد من بياناتك في المنصة. تواصل مع مدير المنصة.</p>}
          </>
        ) : open === "reports" ? <PerformanceReports key={user.id} uid={user.id} name={performanceName || name} /> : (
          <>
            <h1 className="font-display text-2xl sm:text-3xl">{viewing ? viewing.name : CATS.find((c) => c.key === open)!.label}</h1>
            {viewing && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[11px] text-gold">عرض فقط</span>
                <span>{viewing.role}</span>
                <select value={open} onChange={(e) => setOpen(e.target.value as Cat)} className="h-9 rounded-lg border border-border bg-background px-2 text-xs">{CATS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
              </div>
            )}
            <FunctionGrid label="وظائف شواهد الأداء" className="mt-5 print:hidden">
              {([["cv", "السيرة الذاتية"], ["ev", "الشواهد المهنية"], ["portfolio", "ملف الإنجاز الذكي"], ["reports", "التقارير"]] as const).filter(([k]) => k !== "reports" || canTools).map(([k, l]) => (
                <FunctionCard key={k} active={tab === k} onClick={() => setTab(k)} axis="الجودة">{l}</FunctionCard>
              ))}
            </FunctionGrid>
            <div className="mt-6">
              {tab === "cv" ? <CvPanel key={viewing?.uid ?? "me"} readOnly={!!viewing} uid={viewing?.uid ?? user.id} name={viewing?.name ?? name} nameOptions={nameOptions} onNameChange={viewing ? undefined : setPerformanceName} baseSpec={viewing?.spec ?? baseSpec} role={CATS.find((c) => c.key === open)!.label.replace("شواهد أداء ", "")} hidden={hidden} setHidden={setHidden} isAdmin={isAdmin} />
                : tab === "ev" ? <EvidencePanel key={viewing?.uid ?? "me"} ownerName={viewing?.name ?? (performanceName || name)} roleLabel={CATS.find((c) => c.key === open)!.label.replace("شواهد أداء ", "")} readOnly={!!viewing} cat={open} uid={viewing?.uid ?? user.id} isAdmin={isAdmin} />
                  : tab === "reports" ? <PerformanceReports key={viewing?.uid ?? user.id} uid={viewing?.uid ?? user.id} name={viewing?.name ?? performanceName} readOnly={!!viewing} />
                  : <PerformancePortfolio key={`${viewing?.uid ?? "me"}-${open}`} uid={viewing?.uid ?? user.id} name={viewing?.name ?? performanceName} role={CATS.find((c) => c.key === open)!.label.replace("شواهد أداء ", "")} cat={open} hidden={hidden} />}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function Field({ show, k, label, children }: { show: (k: string) => boolean; k: string; label: string; children: React.ReactNode }) {
  return show(k) ? <label className="grid gap-1.5 text-sm"><span className="font-medium">{label}</span>{children}</label> : null;
}

function CvPanel({ uid, name, nameOptions, onNameChange, baseSpec, role, hidden, setHidden, isAdmin, readOnly }: { readOnly?: boolean; uid: string; name: string; nameOptions: string[]; onNameChange: ((name: string) => void) | undefined; baseSpec: string; role: string; hidden: string[]; setHidden: (h: string[]) => void; isAdmin: boolean }) {
  const [cv, setCv] = useState<CV>(EMPTY_CV);
  const [loaded, setLoaded] = useState(false);
  const [preview, setPreview] = useState(!!readOnly);
  const [busy, setBusy] = useState(false);
  const gen = useServerFn(generateVision);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    supabase.from("perf_cv").select("data").eq("user_id", uid).maybeSingle().then(({ data }) => {
      const saved = (data?.data as Partial<CV> | undefined);
      const next = { ...EMPTY_CV, specialization: baseSpec, ...saved, display_name: saved && Object.prototype.hasOwnProperty.call(saved, "display_name") ? saved.display_name ?? "" : name };
      setCv(next); onNameChange?.(next.display_name ?? ""); setLoaded(true);
    });
  }, [uid, baseSpec]);
  const set = (p: Partial<CV>) => {
    const next = { ...cv, ...p }; setCv(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const { error } = await supabase.from("perf_cv").upsert({ user_id: uid, data: next, updated_at: new Date().toISOString() });
      if (error) toast.error("تعذّر الحفظ");
    }, 700);
  };
  const show = (k: string) => !hidden.includes(k);
  const toggleHidden = async (k: string) => {
    const h = hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k];
    setHidden(h);
    await supabase.from("perf_templates").upsert({ category: "__cv", items: h });
  };
  const doVision = async () => {
    setBusy(true);
    try {
      const r = await gen({ data: { role, qualification: cv.qualification, specialization: cv.specialization, rank: cv.rank, years: serviceText(cv.hire_date), experience: cv.experience.slice(0, 2900) } });
      set({ vision: r.vision }); toast.success("وُلّدت الرؤية — عدّلها كما تريد");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  if (!loaded) return <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />;
  const inp = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
  
  if (preview) return (
    <div className="grid gap-4">
      <div className="flex gap-2 print:hidden">{!readOnly && <button onClick={() => setPreview(false)} className="rounded-xl border border-border px-4 py-2 text-sm">رجوع للتعديل</button>}<button onClick={() => safePrint()} className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm text-primary-foreground"><Printer className="h-4 w-4" />طباعة</button></div>
      <div className="perf-cv rounded-2xl border border-border bg-card p-8">
         <div className="border-b-2 border-gold pb-4"><h2 className="font-display text-3xl text-primary">{cv.display_name || "—"}</h2><p className="mt-1 text-muted-foreground">{role}{cv.rank && show("rank") ? ` — ${cv.rank}` : ""}</p>{cv.school_name && <p className="mt-1 text-sm text-muted-foreground">{cv.school_name}</p>}</div>
        {cv.vision && show("vision") && <div className="mt-5"><h3 className="font-bold text-primary">الرؤية المهنية</h3><p className="mt-1 leading-8">{cv.vision}</p></div>}
        <div className="mt-5 grid gap-x-8 gap-y-2 sm:grid-cols-2 text-sm">
          {show("national_id") && cv.national_id && <div><b>السجل المدني:</b> {cv.national_id}</div>}
          {show("qualification") && cv.qualification && <div><b>المؤهل:</b> {cv.qualification}</div>}
          {show("specialization") && cv.specialization && <div><b>التخصص:</b> {cv.specialization}</div>}
          {show("subjects") && cv.subjects.length > 0 && <div><b>مادة التدريس:</b> {cv.subjects.join("، ")}</div>}
          {show("hire_date") && cv.hire_date && <div><b>تاريخ التعيين:</b> {cv.hire_date}</div>}
          {show("service") && cv.show_service && cv.hire_date && <div><b>مدة الخدمة:</b> {serviceText(cv.hire_date)}</div>}
        </div>
        {show("experience") && cv.experience && <div className="mt-5"><h3 className="font-bold text-primary">الخبرات العملية</h3><p className="mt-1 whitespace-pre-line leading-8">{cv.experience}</p></div>}
        {show("courses") && (cv.courses ?? []).some((c) => c.name.trim()) && <div className="mt-5"><h3 className="font-bold text-primary">الدورات التدريبية</h3><table className="mt-2 w-full border-collapse text-sm"><thead><tr className="bg-muted/60 text-right"><th className="border border-border p-2">#</th><th className="border border-border p-2">اسم الدورة</th></tr></thead><tbody>{(cv.courses ?? []).filter((c) => c.name.trim()).map((c, i) => <tr key={i}><td className="border border-border p-2">{(i + 1).toLocaleString("ar-SA", { useGrouping: false })}</td><td className="border border-border p-2">{c.name}</td></tr>)}</tbody></table></div>}
      </div>
      <style>{`@media print{body *{visibility:hidden}.perf-cv,.perf-cv *{visibility:visible}.perf-cv{position:absolute;inset:0;border:0}@page{size:A4 portrait;margin:14mm}}`}</style>
    </div>
  );

  return (
    <div className="grid gap-5">
      {isAdmin && (
        <div className="rounded-2xl border border-dashed border-border p-4">
          <div className="mb-2 text-xs font-bold text-muted-foreground">إعدادات المشرف — الحقول الظاهرة للجميع</div>
          <div className="flex flex-wrap gap-2">{CV_FIELDS.map(([k, l]) => <button key={k} onClick={() => toggleHidden(k)} className={`rounded-full px-3 py-1 text-xs ${hidden.includes(k) ? "border border-border text-muted-foreground line-through" : "bg-primary/10 text-primary"}`}>{l}</button>)}</div>
        </div>
      )}
      <div className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2">
        <div className="grid gap-2 text-sm">
          <label className="grid gap-1.5"><span className="font-medium">الاسم من بيانات المنصة</span><select value={nameOptions.includes(cv.display_name) ? cv.display_name : ""} onChange={(e) => { if (!e.target.value) return; const display_name = e.target.value; set({ display_name }); onNameChange?.(display_name); }} className={inp}><option value="">اختر الاسم</option>{nameOptions.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
          <label className="grid gap-1.5"><span className="text-xs text-muted-foreground">أو اكتب الاسم يدويًا</span><input value={cv.display_name ?? ""} onChange={(e) => { const display_name = e.target.value; set({ display_name }); onNameChange?.(display_name); }} placeholder="اكتب الاسم" className={inp} /></label>
        </div>
        <label className="grid gap-1.5 text-sm"><span className="font-medium">اسم المدرسة</span><input value={cv.school_name} onChange={(e) => set({ school_name: e.target.value })} placeholder="اكتب اسم المدرسة" className={inp} /></label>
        <Field show={show} k="national_id" label="السجل المدني"><input inputMode="numeric" value={cv.national_id} onChange={(e) => set({ national_id: e.target.value.replace(/\D/g, "").slice(0, 10) })} className={inp} /></Field>
        <Field show={show} k="qualification" label="نوع المؤهل"><select value={cv.qualification} onChange={(e) => set({ qualification: e.target.value })} className={inp}><option value="">اختر</option>{["دبلوم", "بكالوريوس", "ماجستير", "دكتوراه"].map((q) => <option key={q}>{q}</option>)}</select></Field>
        <Field show={show} k="specialization" label="التخصص"><input value={cv.specialization} onChange={(e) => set({ specialization: e.target.value })} className={inp} /></Field>
        <Field show={show} k="hire_date" label="تاريخ التعيين"><input type="date" value={cv.hire_date} onChange={(e) => set({ hire_date: e.target.value })} className={inp} /></Field>
        <Field show={show} k="rank" label="الرتبة المهنية"><select value={cv.rank} onChange={(e) => set({ rank: e.target.value })} className={inp}><option value="">اختر</option>{["ممارس", "متقدم", "خبير"].map((q) => <option key={q}>{q}</option>)}</select></Field>
        {show("service") && (
          <div className="grid gap-1.5 text-sm sm:col-span-2"><span className="font-medium">مدة الخدمة</span>
            <div className="flex items-center gap-3"><span className="rounded-xl bg-muted px-3 py-2">{serviceText(cv.hire_date) || "تُحسب من تاريخ التعيين"}</span><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={cv.show_service} onChange={(e) => set({ show_service: e.target.checked })} />إظهارها في السيرة</label></div>
          </div>
        )}
        {show("subjects") && (
          <div className="grid gap-1.5 text-sm sm:col-span-2"><span className="font-medium">مادة التدريس (اختياري)</span>
            <div className="flex flex-wrap gap-2">{SUBJECTS.map((s) => { const on = cv.subjects.includes(s); return <button key={s} type="button" onClick={() => set({ subjects: on ? cv.subjects.filter((x) => x !== s) : [...cv.subjects, s] })} className={`rounded-full px-3 py-1 text-xs ${on ? "bg-primary text-primary-foreground" : "border border-border"}`}>{s}</button>; })}</div>
          </div>
        )}
        {show("experience") && <label className="grid gap-1.5 text-sm sm:col-span-2"><span className="font-medium">الخبرات العملية</span><textarea rows={4} value={cv.experience} onChange={(e) => set({ experience: e.target.value })} className="rounded-xl border border-border bg-background p-3 text-sm" /></label>}
        {show("courses") && !readOnly && (
          <div className="grid gap-2 text-sm sm:col-span-2">
            <div className="flex items-center justify-between"><span className="font-medium">الدورات التدريبية</span><button onClick={() => set({ courses: [...(cv.courses ?? []), { name: "", provider: "", date: "", hours: "" }] })} className="flex items-center gap-1 rounded-lg bg-gold/15 px-3 py-1 text-xs text-gold"><Plus className="h-3 w-3" />إضافة دورة</button></div>
            {(cv.courses ?? []).length === 0 && <p className="rounded-xl border border-dashed border-border p-3 text-center text-xs text-muted-foreground">لم تُضف دورات بعد</p>}
            {(cv.courses ?? []).map((c, i) => {
              const upd = (patch: Partial<Course>) => set({ courses: (cv.courses ?? []).map((x, j) => (j === i ? { ...x, ...patch } : x)) });
              return (
                <div key={i} className="grid gap-2 rounded-xl border border-border bg-background p-3 grid-cols-[1fr_auto]">
                  <input value={c.name} onChange={(e) => upd({ name: e.target.value })} placeholder="اسم الدورة" className={inp} />
                  <button onClick={() => set({ courses: (cv.courses ?? []).filter((_, j) => j !== i) })} aria-label="حذف الدورة" className="rounded-lg p-2 text-destructive"><Trash2 className="h-4 w-4" /></button>
                </div>
              );
            })}
          </div>
        )}
        {show("vision") && (
          <div className="grid gap-1.5 text-sm sm:col-span-2">
            <div className="flex items-center justify-between"><span className="font-medium">الرؤية المهنية</span><button onClick={doVision} disabled={busy} className="flex items-center gap-1 rounded-lg bg-gold/15 px-3 py-1 text-xs text-gold">{busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}توليد تلقائي</button></div>
            <textarea rows={3} value={cv.vision} onChange={(e) => set({ vision: e.target.value })} className="rounded-xl border border-border bg-background p-3 text-sm" />
          </div>
        )}
      </div>
      <div className="flex items-center gap-3"><button onClick={() => setPreview(true)} className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm text-primary-foreground"><Eye className="h-4 w-4" />معاينة السيرة</button><span className="text-xs text-muted-foreground">الحفظ تلقائي</span></div>
    </div>
  );
}

function EvidencePanel({ cat, uid, isAdmin: isAdminProp, readOnly, ownerName = "", roleLabel = "" }: { ownerName?: string; roleLabel?: string; readOnly?: boolean; cat: Cat; uid: string; isAdmin: boolean }) {
  const isAdmin = isAdminProp && !readOnly;
  const [items, setItems] = useState<PerfItem[] | null>(null);
  const [evs, setEvs] = useState<Ev[]>([]);
  const [edit, setEdit] = useState<PerfItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const extract = useServerFn(extractPerfItems);
  const deleteEvidence = useServerFn(deleteOwnEvidence);
  const [deleting, setDeleting] = useState<Ev | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  async function confirmOwnerDelete() {
    if (!deleting || busy) return;
    const parsed = evidenceDeletionInput.safeParse({ id: deleting.id, reason: deleteReason });
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "اكتب سبب الحذف"); return; }
    setBusy(deleting.item_no);
    try {
      await deleteEvidence({ data: parsed.data });
      setEvs((rows) => rows.filter((row) => row.id !== deleting.id));
      setDeleting(null); setDeleteReason(""); toast.success("حُذف الشاهد نهائيًا وحُفظ سبب الحذف");
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذّر حذف الشاهد"); }
    finally { setBusy(null); }
  }
  const pick = useRef<{ no: string; replace?: Ev | undefined } | null>(null);
  const [viewer, setViewer] = useState<{ url: string; name: string; isPdf: boolean } | null>(null);
  const [editing, setEditing] = useState<{ ev: Ev; name: string } | null>(null);
  async function saveName() {
    if (!editing) return;
    const name = editing.name.trim();
    if (!name) { toast.error("اكتب اسم الشاهد"); return; }
    const { error } = await supabase.from("perf_evidence").update({ name }).eq("id", editing.ev.id);
    if (error) { toast.error("تعذّر حفظ التعديل"); return; }
    log("edit", `${cat}/${editing.ev.item_no}/${name}`);
    setEvs((x) => x.map((y) => (y.id === editing.ev.id ? { ...y, name } : y)));
    setEditing(null); toast.success("تم تعديل الشاهد");
  }
  const closeViewer = () => { if (viewer) URL.revokeObjectURL(viewer.url); setViewer(null); };
  const fileRef = useRef<HTMLInputElement>(null);
  const [party, setParty] = useState<{ kind: CelebrationKind; text: string } | null>(null);
  const [card, setCard] = useState(false);
  const [notices, setNotices] = useState<PerfNotice[]>([]);
  const notify = async (n: { kind: "delete" | "move"; item_no: string; to_item?: string; name: string; mime?: string | null; path?: string }) => {
    if (!readOnly) return;
    const { data } = await supabase.from("perf_evidence_notices").insert({ user_id: uid, category: cat, ...n }).select("id, kind, item_no, to_item, name, seen, created_at, path, mime").single();
    if (data) setNotices((x) => [...x, data as PerfNotice]);
  };
  async function markSeen(ids: string[]) {
    if (!ids.length) return;
    await supabase.from("perf_evidence_notices").update({ seen: true }).in("id", ids);
    setNotices((x) => x.map((n) => (ids.includes(n.id) ? { ...n, seen: true } : n)));
  }

  const load = async () => {
    void supabase.from("perf_evidence_notices").select("id, kind, item_no, to_item, name, seen, created_at, path, mime").eq("user_id", uid).eq("category", cat).order("created_at").then(({ data }) => setNotices((data ?? []) as PerfNotice[]));
    const [t, e] = await Promise.all([
      supabase.from("perf_templates").select("items").eq("category", cat).maybeSingle(),
      supabase.from("perf_evidence").select("id, item_no, path, name, mime").eq("user_id", uid).eq("category", cat).order("created_at"),
    ]);
    if (t.error || e.error) { toast.error("تعذّر تحميل الشواهد؛ حاول تحديث الصفحة"); return evs; }
    setItems((t.data?.items as PerfItem[]) ?? []); setEvs(e.data ?? []);
    return e.data ?? [];
  };
  useEffect(() => { void load(); }, [cat, uid]);

  const byItem = useMemo(() => { const m = new Map<string, Ev[]>(); for (const e of evs) m.set(e.item_no, [...(m.get(e.item_no) ?? []), e]); return m; }, [evs]);
  const REQ = 3;
  const done = (items ?? []).filter((i) => (byItem.get(i.no)?.length ?? 0) >= REQ).length;
  const credit = (items ?? []).reduce((s, i) => s + Math.min(byItem.get(i.no)?.length ?? 0, REQ) / REQ, 0);
  const pct = items?.length ? Math.round((credit / items.length) * 100) : 0;

  async function onPdf(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    setBusy("pdf");
    try { setEdit(await extract({ data: { images: await pdfToImages(f, 12) } })); toast.success("استُخرجت البنود — راجعها ثم احفظ"); }
    catch (err) { toast.error((err as Error).message); } finally { setBusy(null); }
  }
  async function saveTpl() {
    if (!edit) return;
    const clean = edit.filter((i) => i.text.trim());
    const { error } = await supabase.from("perf_templates").upsert({ category: cat, items: clean, updated_at: new Date().toISOString() });
    if (error) { toast.error("تعذّر الحفظ"); return; }
    log("template", cat); setItems(clean); setEdit(null); toast.success("حُفظت البنود");
  }
  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []); e.target.value = "";
    const p = pick.current; if (!p || !files.length) return;
    const have = (byItem.get(p.no)?.length ?? 0) - (p.replace ? 1 : 0);
    const room = MAX - have;
    if (room <= 0) { toast.error(`الحد الأقصى ${MAX} شواهد للبند`); return; }
    setBusy(p.no);
    const nos = (items ?? []).map((i) => i.no);
    const before = computeProgress(nos, evs.map((x) => x.item_no));
    try {
      for (const f of files.slice(0, room)) {
        if (!/^image\/|application\/pdf/.test(f.type)) { toast.error(`${f.name}: يُقبل PDF أو صورة فقط`); continue; }
        const blob = await compress(f);
        if (blob.size > MAX_UPLOAD) { toast.error(`${f.name}: الحجم أكبر من ١٠ ميجابايت، صغّر الملف ثم أعد رفعه`); continue; }
        const ext = f.type === "application/pdf" ? "pdf" : blob.type === "image/jpeg" ? "jpg" : (f.name.split(".").pop() || "img");
        const path = `${uid}/${cat}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("perf-evidence").upload(path, blob, { contentType: blob.type || f.type });
        if (up.error) { toast.error(`تعذّر رفع ${f.name}${/size|large|exceed/i.test(up.error.message) ? ": الملف كبير جدًا" : ""}`); continue; }
        const values = { user_id: uid, category: cat, item_no: p.no, path, name: f.name, mime: blob.type || f.type, size: blob.size };
        const saved = p.replace
          ? await supabase.from("perf_evidence").update(values).eq("id", p.replace.id).eq("user_id", uid).select("id").single()
          : await supabase.from("perf_evidence").insert(values).select("id").single();
        if (saved.error) {
          await supabase.storage.from("perf-evidence").remove([path]);
          toast.error(`تعذّر حفظ ${f.name}؛ بقي الشاهد السابق دون تغيير`); continue;
        }
        if (p.replace) {
          const removed = await supabase.storage.from("perf-evidence").remove([p.replace.path]);
          if (removed.error) toast.warning("حُفظ البديل، وتعذّر تنظيف الملف السابق");
        }
        log(p.replace ? "replace" : "upload", `${cat}/${p.no}/${f.name}`);
      }
      if (files.length > room) toast.message(`رُفع ${room} فقط (الحد ${MAX})`);
      const fresh = await load();
      const after = computeProgress(nos, fresh.map((x) => x.item_no));
      const kind = p.replace ? null : celebrationFor(before, after);
      if (kind) {
        const text = kind === "level" ? `ارتقيت للمستوى ${levelFor(after.pct).name}! 🎖️` : lineFor(kind, fresh.length);
        setParty({ kind, text });
        if (kind === "level" || kind === "all") setTimeout(() => setCard(true), 2600);
      }
    } catch { toast.error("تعذّر إكمال الرفع؛ تحقق من الاتصال"); }
    finally { setBusy(null); pick.current = null; }
  }
  async function remove(ev: Ev) {
    if (busy) return;
    if (!readOnly) { setDeleteReason(""); setDeleting(ev); return; }
    if (!isAdminProp || !confirm(`حذف الشاهد «${ev.name}»؟`)) return;
    setBusy(ev.item_no);
    try {
      const archived = await supabase.from("perf_evidence_notices").insert({ user_id: uid, category: cat, kind: "delete", item_no: ev.item_no, name: ev.name, mime: ev.mime, path: ev.path }).select("id").single();
      if (archived.error) throw archived.error;
      const removed = await supabase.from("perf_evidence").delete().eq("id", ev.id).select("id").single();
      if (removed.error) {
        await supabase.from("perf_evidence_notices").delete().eq("id", archived.data.id);
        throw removed.error;
      }
      setEvs((x) => x.filter((y) => y.id !== ev.id));
      await load(); toast.success("حُذف الشاهد من الإنجاز وأُبقي للاطلاع");
    } catch { toast.error("تعذّر حذف الشاهد؛ لم يكتمل الإجراء"); }
    finally { setBusy(null); }
  }
  async function move(ev: Ev, to: string) {
    if ((byItem.get(to)?.length ?? 0) >= MAX) { toast.error("البند المستهدف مكتمل العدد"); return; }
    if (!confirm(`نقل الشاهد «${ev.name}» من البند ${ev.item_no} إلى البند ${to}؟`)) return;
    const { error } = await supabase.from("perf_evidence").update({ item_no: to }).eq("id", ev.id);
    if (error) { toast.error("تعذّر نقل الشاهد"); return; }
    log("move", `${cat}/${ev.item_no}->${to}/${ev.name}`);
    void notify({ kind: "move", item_no: ev.item_no, to_item: to, name: ev.name });
    setEvs((x) => x.map((y) => (y.id === ev.id ? { ...y, item_no: to } : y)));
    toast.success(`نُقل الشاهد إلى البند ${to}`);
  }
  async function view(ev: Ev) {
    const t = toast.loading("جارٍ فتح الشاهد…");
    const { data, error } = await supabase.storage.from("perf-evidence").download(ev.path);
    toast.dismiss(t);
    if (error || !data) { toast.error("تعذّر فتح الشاهد"); return; }
    const blob = new Blob([data], { type: ev.mime || data.type });
    setViewer({ url: URL.createObjectURL(blob), name: ev.name, isPdf: (ev.mime || data.type).includes("pdf") });
  }
  const choose = (no: string, replace?: Ev) => { pick.current = { no, replace }; if (fileRef.current) { fileRef.current.multiple = !replace; fileRef.current.click(); } };

  if (items === null) return <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />;
  const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";

  if (edit) return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2"><b className="ml-auto">مراجعة البنود ({edit.length.toLocaleString("ar-SA", { useGrouping: false })})</b>
        <button onClick={() => setEdit([...edit, { no: String(edit.length + 1), text: "", hint: "" }])} className="flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm"><Plus className="h-4 w-4" />بند</button>
        <button onClick={() => setEdit(null)} className="rounded-lg border border-border px-3 py-2 text-sm">إلغاء</button>
        <button onClick={saveTpl} className="flex items-center gap-1 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"><Check className="h-4 w-4" />حفظ البنود</button>
      </div>
      {edit.map((it, i) => (
        <div key={i} className="grid gap-2 rounded-2xl border border-border bg-card p-3 sm:grid-cols-[70px_1fr_auto]">
          <input value={it.no} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, no: e.target.value } : x)))} className={inp} aria-label="الرقم" />
          <div className="grid gap-2">
            <textarea rows={2} value={it.text} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} className={inp} placeholder="نص البند" />
            <textarea rows={5} value={it.hint} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, hint: e.target.value } : x)))} className={`${inp} resize-y text-xs leading-6`} placeholder="تفسير البند" />
          </div>
          <button onClick={() => setEdit(edit.filter((_, j) => j !== i))} className="self-start rounded-lg p-2 text-destructive" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
    </div>
  );

  return (
    <div className="grid gap-4">
      <Dialog open={!!deleting} onOpenChange={(open) => { if (!open && !busy) setDeleting(null); }}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader><DialogTitle>حذف الشاهد نهائيًا</DialogTitle><DialogDescription>سيُحذف «{deleting?.name}» وملفه نهائيًا، ولن يمكن استعادته.</DialogDescription></DialogHeader>
          <label className="grid gap-2 text-sm">سبب الحذف <textarea aria-label="سبب الحذف" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} maxLength={1000} rows={3} disabled={!!busy} className="w-full rounded-lg border border-border bg-background p-3" /></label>
          <div className="flex justify-end gap-2"><Button variant="outline" disabled={!!busy} onClick={() => setDeleting(null)}>إلغاء</Button><Button variant="destructive" disabled={!!busy || !deleteReason.trim()} onClick={() => void confirmOwnerDelete()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}حذف نهائي</Button></div>
        </DialogContent>
      </Dialog>
      {viewer && (
        <div className="fixed inset-0 z-[120] flex flex-col bg-background">
          <div className="flex items-center gap-2 border-b border-border p-3">
            <b className="flex-1 truncate text-sm">{viewer.name}</b>
            <a href={viewer.url} download={viewer.name} className="rounded-lg border border-border px-3 py-1.5 text-xs">تنزيل</a>
            <button onClick={closeViewer} aria-label="إغلاق" className="rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground"><X className="h-4 w-4" /></button>
          </div>
          <div className="flex-1 overflow-auto bg-muted">
            {viewer.isPdf ? <iframe src={viewer.url} title={viewer.name} className="h-full w-full" /> : <img src={viewer.url} alt={viewer.name} className="mx-auto max-w-full" />}
          </div>
        </div>
      )}
      <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={onUpload} />
      {editing && (
        <div className="fixed inset-0 z-[120] grid place-items-center bg-foreground/40 p-4" onClick={() => setEditing(null)}>
          <div className="grid w-full max-w-md gap-3 rounded-2xl border border-border bg-card p-4" onClick={(e) => e.stopPropagation()}>
            <b className="text-sm">تعديل الشاهد</b>
            <label className="grid gap-1 text-xs text-muted-foreground">اسم الشاهد
              <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
            </label>
            <button onClick={() => { const { ev } = editing; setEditing(null); choose(ev.item_no, ev); }} className="flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"><Upload className="h-4 w-4" />استبدال الملف بملف آخر</button>
            <div className="flex gap-2">
              <button onClick={() => setEditing(null)} className="flex-1 rounded-lg border border-border px-3 py-2 text-sm">إلغاء</button>
              <button onClick={() => void saveName()} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"><Check className="h-4 w-4" />حفظ</button>
            </div>
          </div>
        </div>
      )}
      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-border p-4">
          <span className="ml-auto text-xs font-bold text-muted-foreground">إدارة النموذج (للمشرف)</span>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">{busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}رفع ملف PDF المرجعي<input type="file" accept="application/pdf" className="hidden" onChange={onPdf} disabled={!!busy} /></label>
          {items.length > 0 && <button onClick={() => setEdit(items)} className="flex items-center gap-1 rounded-lg border border-border px-4 py-2 text-sm"><Pencil className="h-4 w-4" />تعديل البنود والشرح</button>}
        </div>
      )}
      {items.length === 0 ? <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">لم تُضف بنود هذا الشاهد بعد{isAdmin ? " — ارفع ملف PDF المرجعي." : "."}</p> : (
        <>
          {(() => {
            const fresh = notices.filter((n) => !n.seen);
            if (!fresh.length) return null;
            return (
              <div className="relative overflow-hidden rounded-2xl border border-gold/50 bg-gradient-to-l from-primary/10 via-card to-gold/10 p-4 shadow-sm animate-in fade-in slide-in-from-top-2">
                <div className="mb-3 flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-full bg-gold/20 text-lg">🔔</span><div className="font-display text-base font-extrabold">تنبيهات من المشرف على شواهدك</div><span className="mr-auto rounded-full bg-destructive px-2 py-0.5 text-[11px] font-bold text-destructive-foreground">{fresh.length.toLocaleString("ar-SA")}</span></div>
                <div className="grid gap-2">
                  {fresh.map((n) => (
                    <div key={n.id} className={`rounded-xl border-r-4 bg-background/80 p-3 text-sm ${n.kind === "delete" ? "border-destructive" : "border-primary"}`}>
                      <div className="font-medium">{n.kind === "delete" ? <>🗂️ حُذف الشاهد «{n.name}» من البند {n.item_no}</> : <>🔀 نُقل الشاهد «{n.name}» من البند {n.item_no} إلى البند {n.to_item}</>}</div>
                      <div className="mt-1 text-xs leading-6 text-gold">{noticeLine(n)}</div>
                    </div>
                  ))}
                </div>
                {!readOnly && <button onClick={() => void markSeen(fresh.map((n) => n.id))} className="mt-3 rounded-lg bg-primary px-4 py-1.5 text-xs text-primary-foreground">تم، فهمت 👍</button>}
              </div>
            );
          })()}
          {party && <Celebration kind={party.kind} text={party.text} onDone={() => setParty(null)} />}
          {card && <LevelCard pct={pct} name={ownerName} role={roleLabel} onClose={() => setCard(false)} />}
          <div className="flex flex-wrap items-center gap-5 rounded-2xl border border-gold/40 bg-card p-4">
            <GoldRing pct={pct} />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-gold">مؤشر الإنجاز — المستوى {levelFor(pct).name}</div>
              <div className="mt-1 font-display text-lg font-extrabold">{levelFor(pct).title}</div>
              <div className="text-sm text-muted-foreground">{done.toLocaleString("ar-SA", { useGrouping: false })} من {items.length.toLocaleString("ar-SA", { useGrouping: false })} بنود مكتملة · {levelFor(pct).message}</div>
              {(() => { const n = nearestItem(items.map((i) => i.no), Object.fromEntries(items.map((i) => [i.no, byItem.get(i.no)?.length ?? 0]))); return n && !readOnly ? <div className="mt-2 rounded-lg bg-gold/10 px-3 py-1.5 text-xs text-foreground">💡 البند {n.no} ينتظرك — {n.left === 1 ? "شاهد واحد فقط" : `${n.left.toLocaleString("ar-SA")} شواهد`} ويكتمل!</div> : null; })()}
              <button onClick={() => setCard(true)} className="mt-3 rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground">بطاقة إنجازي</button>
            </div>
          </div>
          {items.map((it) => {
            const list = byItem.get(it.no) ?? [];
            const ok = list.length >= 3;
            const gone = notices.filter((n) => n.kind === "delete" && n.item_no === it.no);
            const movedIn = new Set(notices.filter((n) => n.kind === "move" && n.to_item === it.no).map((n) => n.name));
            return (
              <div key={it.no} className={`grid min-w-0 gap-3 rounded-2xl border bg-card p-4 ${ok ? "border-primary/40" : "border-border"}`}>
                <div className="flex items-start gap-3">
                  <span className={`grid h-8 min-w-8 shrink-0 place-items-center rounded-full px-2 text-xs font-bold ${ok ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{it.no}</span>
                  <div className="min-w-0 flex-1"><div className="font-medium leading-7">{it.text}</div>{it.hint && <div className="mt-2 whitespace-pre-line border-r-2 border-primary/30 pr-3 text-xs leading-6 text-muted-foreground"><span className="font-bold text-foreground">التفسير: </span>{it.hint}</div>}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] ${ok ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>{ok ? "مكتمل" : `غير مكتمل (${Math.min(list.length, 3).toLocaleString("ar-SA", { useGrouping: false })}/٣)`}</span>
                  <span className="text-xs text-muted-foreground">{list.length.toLocaleString("ar-SA", { useGrouping: false })} / {MAX.toLocaleString("ar-SA", { useGrouping: false })} شواهد</span>
                  {!readOnly && <button disabled={list.length >= MAX || !!busy} onClick={() => choose(it.no)} className="mr-auto flex items-center gap-1 rounded-lg bg-gold/15 px-3 py-1.5 text-xs text-gold disabled:opacity-40">{busy === it.no ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}رفع شاهد</button>}
                </div>
                {gone.length > 0 && (
                  <div className="grid gap-1.5">
                    {gone.map((n) => (
                      <div key={n.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-dashed border-destructive/40 bg-destructive/5 px-3 py-1.5 text-xs text-muted-foreground" title="حذفه المشرف — لا يمكن التحكم فيه">
                        <Lock className="h-3.5 w-3.5 shrink-0 text-destructive" /><span className="min-w-0 flex-1 truncate line-through">{n.name}</span>
                        <span className="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">حذفه المشرف · للاطلاع فقط</span>
                        {n.path && <button onClick={() => view({ id: n.id, item_no: n.item_no, path: n.path!, name: n.name, mime: n.mime ?? "" })} aria-label="اطلاع على الشاهد المحذوف" className="p-1 text-primary"><Eye className="h-4 w-4" /></button>}
                      </div>
                    ))}
                  </div>
                )}
                {list.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                    {list.map((ev) => (
                      <div key={ev.id} className="flex min-w-0 flex-col gap-2 rounded-lg border border-border p-2 text-xs">
                        <EvidenceThumbnail bucket="perf-evidence" path={ev.path} mime={ev.mime} name={ev.name} onOpen={() => void view(ev)} />
                        <span className="min-w-0 flex-1 line-clamp-2 break-all font-medium" title={ev.name}>{ev.name}</span>{movedIn.has(ev.name) && <span className="text-[10px] font-bold text-primary">🔀 نقله المشرف هنا</span>}
                        <div className="flex flex-wrap items-center gap-1 border-t border-border pt-2">
                        <Button size="icon" variant="ghost" onClick={() => void view(ev)} aria-label="معاينة" title="معاينة"><Eye className="size-4" /></Button>
                        {!readOnly && <Button size="icon" variant="ghost" disabled={!!busy} onClick={() => setEditing({ ev, name: ev.name })} aria-label="تعديل الشاهد" title="تعديل الشاهد" className="text-gold"><Pencil className="size-4" /></Button>}
                        {(!readOnly || isAdminProp) && items.length > 1 && (
                          <select value="" onChange={(e) => { if (e.target.value) void move(ev, e.target.value); }} aria-label="نقل إلى بند آخر" title="نقل إلى بند آخر" className="max-w-[9rem] rounded-md border border-border bg-background px-1.5 py-1 text-[11px]">
                            <option value="">نقل إلى…</option>
                            {items.filter((x) => x.no !== it.no).map((x) => <option key={x.no} value={x.no} disabled={(byItem.get(x.no)?.length ?? 0) >= MAX}>البند {x.no}{(byItem.get(x.no)?.length ?? 0) >= MAX ? " (ممتلئ)" : ""}</option>)}
                          </select>
                        )}
                        {(!readOnly || isAdminProp) && <Button size="icon" variant="ghost" disabled={!!busy} onClick={() => void remove(ev)} aria-label="حذف الشاهد" title="حذف الشاهد" className="h-8 w-8 shrink-0 text-destructive"><Trash2 className="h-4 w-4" /></Button>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
