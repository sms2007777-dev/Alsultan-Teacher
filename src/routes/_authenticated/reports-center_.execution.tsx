import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ClipboardCheck, Eye, ImagePlus, Loader2, Pencil, Plus, Printer, Save, Search, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { printPage } from "@/lib/print";
import { hijri } from "@/lib/accountability";
import { PdfPages } from "@/components/pdf-pages";
import moeLogo from "@/assets/moe-official-logo.png";
import { mergeTypes, toLines } from "@/lib/execution-reports";
import { compareGradeLabels } from "@/lib/grade-order";
import { draftExecution, type ExecDraft } from "@/lib/execution-ai.functions";

export const Route = createFileRoute("/_authenticated/reports-center_/execution")({
  head: () => ({
    meta: [
      { title: "تقارير التنفيذ | منصة السلطان المدرسية" },
      { name: "description", content: "إعداد تقارير تنفيذ البرامج والورش والمبادرات المدرسية موثقة بالصور والشواهد بمقاس A4." },
      { property: "og:title", content: "تقارير التنفيذ" },
      { property: "og:description", content: "تقرير تنفيذ متكامل وموثق خلال دقائق." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

type Kind = "teacher" | "student" | "class" | "manual";
type Person = { name: string; kind: Kind };
type Item = { id: string; path: string; kind: "image" | "pdf"; name: string; caption: string };
type Rep = {
  id: string; owner_id?: string; report_type: string; title: string; executor: string; exec_date: string | null; place: string;
  audience: string; beneficiaries: number | null; participants: Person[]; objectives: string; procedure: string; results: string;
  recommendations: string; intro: string; items: Item[]; academic_year: string; semester: string; updated_at?: string; created_at?: string;
};
const KLabel: Record<Kind, string> = { teacher: "معلم", student: "طالب", class: "صف", manual: "إضافة يدوية" };
const ad = (n: number | string) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
const uid = () => Math.random().toString(36).slice(2, 10);
const blank = (name: string): Rep => ({
  id: "", report_type: "", title: "", executor: name, exec_date: new Date().toISOString().slice(0, 10), place: "", audience: "",
  beneficiaries: null, participants: [], objectives: "", procedure: "", results: "", recommendations: "", intro: "", items: [],
  academic_year: "1448", semester: "الأول",
});
const toRow = (r: Rep) => { const { id: _i, owner_id: _o, updated_at: _u, created_at: _c, ...rest } = r; return rest as never; };
async function sha(file: File) {
  const buf = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

function Page() {
  const { isAdmin, user } = Route.useRouteContext();
  const [list, setList] = useState<Rep[]>([]);
  const [loading, setLoading] = useState(true);
  const [cur, setCur] = useState<Rep | null>(null);
  const [custom, setCustom] = useState<{ id: string; name: string; created_by: string }[]>([]);
  const [teachers, setTeachers] = useState<string[]>([]);
  const [students, setStudents] = useState<string[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [myName, setMyName] = useState("");
  const [school, setSchool] = useState({ name: "", principal: "" });
  const [q, setQ] = useState(""); const [ft, setFt] = useState("");

  useEffect(() => {
    void (async () => {
      const [reps, ty, ts, cl, ra, prof, sp] = await Promise.all([
        supabase.from("execution_reports").select("*").order("updated_at", { ascending: false }),
        supabase.from("execution_report_types").select("id, name, created_by").order("created_at"),
        supabase.from("teachers").select("full_name").order("full_name"),
        supabase.from("classes").select("grade, name, section").order("grade"),
        supabase.from("result_analyses").select("grade, section, students").limit(500),
        supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
        supabase.from("school_profile").select("school_name, print_school, principal_name").eq("id", 1).maybeSingle(),
      ]);
      setList((reps.data ?? []) as unknown as Rep[]);
      setCustom((ty.data ?? []) as never);
      setTeachers([...new Set((ts.data ?? []).map((t) => t.full_name?.trim()).filter(Boolean) as string[])]);
      setClasses([...new Set((cl.data ?? []).map((c) => [c.grade, c.name || c.section].filter(Boolean).join(" / ")))].sort(compareGradeLabels));
      const st = new Set<string>();
      for (const a of (ra.data ?? []) as { students: { name?: string }[] | null }[]) for (const s of a.students ?? []) if (s?.name?.trim()) st.add(s.name.trim());
      setStudents([...st].sort((a, b) => a.localeCompare(b, "ar")));
      setMyName(prof.data?.display_name ?? "");
      setSchool({ name: sp.data?.print_school || sp.data?.school_name || "", principal: sp.data?.principal_name || "" });
      setLoading(false);
    })();
  }, [user.id]);

  const types = useMemo(() => mergeTypes(custom.map((c) => c.name)), [custom]);
  const shown = useMemo(() => list.filter((r) => (!ft || r.report_type === ft)
    && (!q.trim() || [r.title, r.executor, r.place, r.report_type, r.exec_date ?? ""].some((x) => x.includes(q.trim())))), [list, q, ft]);
  const upsertLocal = (r: Rep) => setList((l) => [r, ...l.filter((x) => x.id !== r.id)]);

  const addType = async (name: string) => {
    const n = name.trim().replace(/\s+/g, " ");
    if (n.length < 2) return null;
    if (types.includes(n)) return n;
    const { data, error } = await supabase.from("execution_report_types").insert({ name: n }).select("id, name, created_by").single();
    if (error) { toast.error("تعذر حفظ النوع"); return null; }
    setCustom((c) => [...c, data as never]); toast.success("أُضيف النوع للقائمة للاستخدام لاحقًا");
    return n;
  };
  const delType = async (name: string) => {
    const t = custom.find((c) => c.name === name); if (!t || !confirm(`حذف النوع «${name}» من القائمة؟`)) return;
    const { error } = await supabase.from("execution_report_types").delete().eq("id", t.id);
    if (error) { toast.error("تعذر الحذف"); return; }
    setCustom((c) => c.filter((x) => x.id !== t.id));
  };
  const remove = async (r: Rep) => {
    if (!confirm(`حذف التقرير «${r.title}»؟`)) return;
    const { error } = await supabase.from("execution_reports").delete().eq("id", r.id);
    if (error) { toast.error("تعذر الحذف"); return; }
    setList((l) => l.filter((x) => x.id !== r.id));
  };

  if (cur) return <Editor init={cur} userId={user.id} types={types} custom={custom} isAdmin={isAdmin} addType={addType} delType={delType}
    lists={{ teachers, students, classes }} school={school} onBack={() => setCur(null)} onSaved={upsertLocal} />;

  return (
    <div dir="rtl" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex items-center gap-3">
        <Link to="/reports-center" className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></Link>
        <div className="section-nav-glyph h-11 w-11"><ClipboardCheck className="h-6 w-6" /></div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold">تقارير التنفيذ</h1>
          <p className="text-xs text-muted-foreground">تقرير تنفيذ متكامل وموثق بالصور والشواهد خلال دقائق</p>
        </div>
        <button onClick={() => setCur(blank(myName))} className="flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"><Plus className="h-4 w-4" />تقرير جديد</button>
      </div>
      <div className="mb-4 flex flex-wrap gap-2 rounded-xl border border-border bg-card p-3">
        <div className="relative min-w-48 flex-1"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو المنفذ أو المكان أو التاريخ" className="w-full rounded-lg border border-input bg-background py-2 pr-9 pl-3 text-sm" /></div>
        <select value={ft} onChange={(e) => setFt(e.target.value)} className="min-w-0 rounded-lg border border-input bg-background px-2 py-2 text-sm"><option value="">كل الأنواع</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
      </div>
      {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        : !shown.length ? <p className="rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">لا توجد تقارير تنفيذ بعد — اضغط «تقرير جديد»</p>
        : <div className="grid gap-3 md:grid-cols-2">{shown.map((r) => (
          <div key={r.id} className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
            <button onClick={() => setCur(r)} className="min-w-0 flex-1 text-right">
              <h3 className="font-extrabold">{r.title || "بدون عنوان"}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{r.report_type || "—"}</p>
              <p className="text-xs text-muted-foreground">{r.executor || "—"} · {r.exec_date ? hijri(r.exec_date) : "—"} · {ad(r.items.length)} شاهد</p>
            </button>
            <button onClick={() => void remove(r)} className="rounded-lg p-2 text-destructive hover:bg-destructive/10" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
          </div>))}</div>}
    </div>
  );
}

function Editor({ init, userId, types, custom, isAdmin, addType, delType, lists, school, onBack, onSaved }: {
  init: Rep; userId: string; types: string[]; custom: { name: string; created_by: string }[]; isAdmin: boolean;
  addType: (n: string) => Promise<string | null>; delType: (n: string) => Promise<void>;
  lists: { teachers: string[]; students: string[]; classes: string[] }; school: { name: string; principal: string };
  onBack: () => void; onSaved: (r: Rep) => void;
}) {
  const [r, setR] = useState<Rep>(init);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [newType, setNewType] = useState<string | null>(null);
  const [pk, setPk] = useState<Kind>("teacher"); const [pv, setPv] = useState("");
  const [sug, setSug] = useState<ExecDraft | null>(null);
  const draft = useServerFn(draftExecution);
  const set = <K extends keyof Rep>(k: K, v: Rep[K]) => setR((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    const paths = r.items.map((i) => i.path).filter((p) => !urls[p]);
    if (!paths.length) return;
    void supabase.storage.from("school-reports").createSignedUrls(paths, 3600).then(({ data }) => {
      const m: Record<string, string> = {};
      (data ?? []).forEach((d) => { if (d.path && d.signedUrl) m[d.path] = d.signedUrl; });
      setUrls((u) => ({ ...u, ...m }));
    });
  }, [r.items, urls]);

  const save = async () => {
    if (!r.report_type) { toast.error("اختر نوع التقرير"); return; }
    if (!r.title.trim()) { toast.error("اكتب اسم التنفيذ"); return; }
    setSaving(true);
    const res = r.id
      ? await supabase.from("execution_reports").update(toRow(r)).eq("id", r.id).select().single()
      : await supabase.from("execution_reports").insert({ ...(toRow(r) as object), owner_id: userId } as never).select().single();
    setSaving(false);
    if (res.error) { toast.error("تعذر الحفظ"); return; }
    const saved = res.data as unknown as Rep; setR(saved); onSaved(saved); toast.success("تم حفظ التقرير");
  };

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    const used = new Set(r.items.map((i) => i.path)); const added: Item[] = [];
    for (const f of Array.from(files)) {
      const isPdf = f.type === "application/pdf";
      if (!isPdf && !f.type.startsWith("image/")) { toast.error(`${f.name}: صور أو PDF فقط`); continue; }
      const path = `${userId}/exec/${await sha(f)}.${isPdf ? "pdf" : (f.name.split(".").pop() || "jpg").toLowerCase()}`;
      if (used.has(path)) continue;
      const { error } = await supabase.storage.from("school-reports").upload(path, f, { upsert: true, contentType: f.type });
      if (error) { toast.error(`تعذر رفع ${f.name}`); continue; }
      used.add(path); added.push({ id: uid(), path, kind: isPdf ? "pdf" : "image", name: f.name, caption: "" });
    }
    setUploading(false);
    set("items", [...r.items, ...added]);
  };

  const addPerson = (name: string, kind: Kind) => {
    const n = name.trim(); if (!n || r.participants.some((p) => p.name === n && p.kind === kind)) return;
    set("participants", [...r.participants, { name: n, kind }]); setPv("");
  };
  const options = pk === "teacher" ? lists.teachers : pk === "student" ? lists.students : pk === "class" ? lists.classes : [];

  const generate = async () => {
    if (!r.report_type || !r.title.trim()) { toast.error("اختر النوع واكتب اسم التنفيذ أولًا"); return; }
    setBusy(true);
    try {
      const out = await draft({ data: { type: r.report_type, title: r.title, executor: r.executor, date: r.exec_date ? hijri(r.exec_date) : "", place: r.place, audience: r.audience,
        beneficiaries: r.beneficiaries == null ? "" : String(r.beneficiaries), objectives: r.objectives, procedure: r.procedure, results: r.results, recommendations: r.recommendations } });
      setSug(out);
    } catch { toast.error("تعذرت الصياغة الآن، حاول لاحقًا"); }
    setBusy(false);
  };
  const useSug = (k: keyof ExecDraft) => { if (sug) { set(k, sug[k]); setSug({ ...sug, [k]: "" }); } };

  const doc = <ExecDoc r={r} urls={urls} school={school} interactive={!printing} />;
  if (printing) return doc;
  const doPrint = () => { setPrinting(true); setTimeout(() => { void printPage().finally(() => setPrinting(false)); }, 1200); };
  const inp = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
  const lbl = "block text-xs font-bold";
  const isCustom = custom.some((c) => c.name === r.report_type && (c.created_by === userId || isAdmin));

  return (
    <div dir="rtl" className="mx-auto max-w-5xl px-3 py-5 sm:px-6">
      <div className="sticky top-0 z-10 -mx-3 mb-4 flex flex-wrap items-center gap-2 border-b border-border bg-background/95 px-3 py-2 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <button onClick={onBack} className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></button>
        <h1 className="min-w-0 flex-1 truncate font-extrabold">{r.title || "تقرير تنفيذ جديد"}</h1>
        <button onClick={() => setPreview((p) => !p)} className="flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-bold">{preview ? <><Pencil className="h-4 w-4" />تعديل</> : <><Eye className="h-4 w-4" />معاينة</>}</button>
        <button onClick={doPrint} className="flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-bold"><Printer className="h-4 w-4" />طباعة / PDF</button>
        <button disabled={saving} onClick={() => void save()} className="flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}حفظ</button>
      </div>

      {preview ? <div className="overflow-x-auto rounded-xl bg-muted p-2">{doc}</div> : (
        <div className="space-y-4">
          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="mb-3 font-extrabold">بيانات التنفيذ</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <span className={lbl}>نوع التقرير</span>
                {newType === null ? (
                  <div className="flex gap-2">
                    <select value={r.report_type} onChange={(e) => { if (e.target.value === "__new") setNewType(""); else set("report_type", e.target.value); }} className={inp}>
                      <option value="">— اختر نوع التقرير —</option>
                      {types.map((t) => <option key={t}>{t}</option>)}
                      <option value="__new">+ إضافة نوع جديد…</option>
                    </select>
                    {isCustom && <button onClick={() => void delType(r.report_type).then(() => set("report_type", ""))} className="rounded-lg border border-border px-2 text-destructive" aria-label="حذف النوع"><Trash2 className="h-4 w-4" /></button>}
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input autoFocus value={newType} onChange={(e) => setNewType(e.target.value)} placeholder="مثال: تقرير تنفيذ يوم مفتوح" className={inp} />
                    <button onClick={async () => { const n = await addType(newType); if (n) { set("report_type", n); setNewType(null); } }} className="rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground">حفظ</button>
                    <button onClick={() => setNewType(null)} className="rounded-lg border border-border px-2" aria-label="إلغاء"><X className="h-4 w-4" /></button>
                  </div>
                )}
              </div>
              <label className={`${lbl} sm:col-span-2`}>اسم التنفيذ<input value={r.title} onChange={(e) => set("title", e.target.value)} className={inp} /></label>
              <label className={lbl}>المنفذ
                <input list="exec-teachers" value={r.executor} onChange={(e) => set("executor", e.target.value)} className={inp} placeholder="اختر من القائمة أو اكتب" />
                <datalist id="exec-teachers">{lists.teachers.map((t) => <option key={t} value={t} />)}</datalist>
              </label>
              <label className={lbl}>التاريخ<input type="date" value={r.exec_date ?? ""} onChange={(e) => set("exec_date", e.target.value || null)} className={inp} />{r.exec_date && <span className="font-normal text-muted-foreground">{hijri(r.exec_date)}</span>}</label>
              <label className={lbl}>المكان<input list="exec-places" value={r.place} onChange={(e) => set("place", e.target.value)} className={inp} />
                <datalist id="exec-places">{["المسرح المدرسي", "مصادر التعلم", "الساحة المدرسية", "قاعة التدريب", "الفصل الدراسي", "المعمل", "عن بُعد"].map((p) => <option key={p} value={p} />)}</datalist></label>
              <label className={lbl}>الفئة المستهدفة<input list="exec-aud" value={r.audience} onChange={(e) => set("audience", e.target.value)} className={inp} />
                <datalist id="exec-aud">{["الطلاب", "المعلمون", "أولياء الأمور", "منسوبو المدرسة", ...lists.classes].map((p) => <option key={p} value={p} />)}</datalist></label>
              <label className={lbl}>عدد المستفيدين<input type="number" min={0} inputMode="numeric" value={r.beneficiaries ?? ""} onChange={(e) => set("beneficiaries", e.target.value === "" ? null : Math.max(0, Number(e.target.value)))} className={inp} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className={lbl}>العام<select value={r.academic_year} onChange={(e) => set("academic_year", e.target.value)} className={inp}>{["1447", "1448", "1449"].map((y) => <option key={y} value={y}>{y}هـ</option>)}</select></label>
                <label className={lbl}>الفصل<select value={r.semester} onChange={(e) => set("semester", e.target.value)} className={inp}>{["الأول", "الثاني", "الثالث"].map((s) => <option key={s}>{s}</option>)}</select></label>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="mb-1 font-extrabold">المشاركون والمستفيدون</h2>
            <p className="mb-3 text-xs text-muted-foreground">تُسحب الأسماء من المنصة، ويمكنك الإضافة يدويًا.</p>
            <div className="flex flex-wrap gap-2">
              <select value={pk} onChange={(e) => { setPk(e.target.value as Kind); setPv(""); }} className="rounded-lg border border-input bg-background px-2 py-2 text-sm">
                {(Object.keys(KLabel) as Kind[]).map((k) => <option key={k} value={k}>{KLabel[k]}</option>)}
              </select>
              <input list="exec-people" value={pv} onChange={(e) => setPv(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addPerson(pv, pk); }} placeholder={pk === "manual" ? "اكتب الاسم" : `ابحث (${ad(options.length)} متاح)`} className="min-w-40 flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm" />
              <datalist id="exec-people">{options.map((o) => <option key={o} value={o} />)}</datalist>
              <button onClick={() => addPerson(pv, pk)} className="rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground">إضافة</button>
              {pk !== "manual" && options.length > 0 && <button onClick={() => set("participants", [...r.participants, ...options.filter((o) => !r.participants.some((p) => p.name === o && p.kind === pk)).map((name) => ({ name, kind: pk }))])} className="rounded-lg border border-border px-3 text-xs font-bold">إضافة الكل</button>}
            </div>
            {r.participants.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">
              {r.participants.map((p, i) => <span key={i} className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs">{p.name}<span className="text-muted-foreground">· {KLabel[p.kind]}</span><button onClick={() => set("participants", r.participants.filter((_, j) => j !== i))} aria-label="إزالة"><X className="h-3 w-3" /></button></span>)}
              <button onClick={() => set("participants", [])} className="text-xs text-destructive">مسح الكل</button>
            </div>}
            {r.participants.length > 0 && r.beneficiaries == null && <button onClick={() => set("beneficiaries", r.participants.filter((p) => p.kind !== "class").length)} className="mt-2 text-xs font-bold text-primary">اعتماد عدد المستفيدين = {ad(r.participants.filter((p) => p.kind !== "class").length)}</button>}
          </section>

          <section className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="flex-1 font-extrabold">المحتوى</h2>
              <button disabled={busy} onClick={() => void generate()} className="flex items-center gap-1 rounded-lg border border-gold bg-gold/10 px-3 py-2 text-xs font-bold disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 text-gold" />}صياغة تربوية ذكية</button>
            </div>
            {sug && (
              <div className="mb-3 space-y-2 rounded-xl border border-gold/50 bg-gold/5 p-3 text-sm">
                <div className="flex items-center"><b className="flex-1">مقترحات للمراجعة (لا تُحفظ إلا باعتمادك) — النتائج لا تُقترح لأنها تُكتب مما تحقق فعلًا</b><button onClick={() => setSug(null)} aria-label="إغلاق"><X className="h-4 w-4" /></button></div>
                {(["intro", "objectives", "procedure", "recommendations"] as const).filter((k) => sug[k]).map((k) => (
                  <div key={k} className="rounded-lg border border-border bg-card p-2">
                    <div className="mb-1 text-xs font-bold text-muted-foreground">{{ intro: "المقدمة", objectives: "الأهداف", procedure: "آلية التنفيذ", recommendations: "التوصيات" }[k]}</div>
                    <p className="whitespace-pre-wrap">{sug[k]}</p>
                    <button onClick={() => useSug(k)} className="mt-1 text-xs font-bold text-primary">{r[k].trim() ? "استبدال النص الحالي" : "استخدام"}</button>
                  </div>))}
              </div>
            )}
            <div className="grid gap-3">
              <label className={lbl}>المقدمة<textarea rows={3} value={r.intro} onChange={(e) => set("intro", e.target.value)} className={inp} /></label>
              <label className={lbl}>الأهداف (كل هدف في سطر)<textarea rows={4} value={r.objectives} onChange={(e) => set("objectives", e.target.value)} className={inp} /></label>
              <label className={lbl}>آلية التنفيذ (كل خطوة في سطر)<textarea rows={4} value={r.procedure} onChange={(e) => set("procedure", e.target.value)} className={inp} /></label>
              <label className={lbl}>النتائج المتحققة (ما تحقق فعلًا)<textarea rows={4} value={r.results} onChange={(e) => set("results", e.target.value)} className={inp} /></label>
              <label className={lbl}>التوصيات<textarea rows={3} value={r.recommendations} onChange={(e) => set("recommendations", e.target.value)} className={inp} /></label>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center gap-2">
              <h2 className="flex-1 font-extrabold">الصور والشواهد والمستندات</h2>
              <label className="flex cursor-pointer items-center gap-1 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}إرفاق
                <input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} /></label>
            </div>
            {!r.items.length ? <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">أرفق صورًا متعددة أو ملفات PDF</p>
              : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{r.items.map((it, i) => (
                <div key={it.id} className="rounded-lg border border-border p-2">
                  {it.kind === "image" ? (urls[it.path] ? <img src={urls[it.path]} alt={it.name} className="h-28 w-full rounded object-cover" /> : <div className="h-28 rounded bg-muted" />)
                    : <div className="flex h-28 items-center justify-center rounded bg-muted text-xs font-bold">PDF · {it.name}</div>}
                  <input value={it.caption} onChange={(e) => set("items", r.items.map((x) => x.id === it.id ? { ...x, caption: e.target.value } : x))} placeholder="وصف الشاهد" className="mt-1 w-full rounded border border-input bg-background px-2 py-1 text-xs" />
                  <div className="mt-1 flex gap-1">
                    <button onClick={() => { if (i > 0) { const a = [...r.items]; [a[i - 1], a[i]] = [a[i]!, a[i - 1]!]; set("items", a); } }} className="rounded border border-border px-1.5 text-xs">↑</button>
                    <button onClick={() => { if (i < r.items.length - 1) { const a = [...r.items]; [a[i + 1], a[i]] = [a[i]!, a[i + 1]!]; set("items", a); } }} className="rounded border border-border px-1.5 text-xs">↓</button>
                    <button onClick={() => set("items", r.items.filter((x) => x.id !== it.id))} className="mr-auto p-1 text-destructive" aria-label="حذف"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>))}</div>}
          </section>
        </div>
      )}
    </div>
  );
}

function ExecDoc({ r, urls, school, interactive = true }: { r: Rep; urls: Record<string, string>; school: { name: string; principal: string }; interactive?: boolean }) {
  const a = "var(--royal-700)", b = "var(--accent-gold)";
  const imgs = r.items.filter((i) => i.kind === "image"); const pdfs = r.items.filter((i) => i.kind === "pdf");
  const pageRef = useRef<HTMLElement>(null);
  const [zoomState, setZoomState] = useState<{ z: number; w: number } | null>(null);
  const [mode, setMode] = useState<"auto" | number>("auto");
  const sig = useMemo(() => JSON.stringify(r).length + r.items.length * 7 + r.participants.length, [r]);
  const urlSig = r.items.map((i) => (urls[i.path] ? "1" : "0")).join("");
  const effZ = mode === "auto" ? (zoomState?.z ?? 1) : mode;
  const bodyStyle = zoomState && effZ < 0.999 ? { zoom: effZ, width: `${(zoomState.w / effZ).toFixed(2)}px` } : undefined;
  const clampZ = (z: number) => Math.min(1, Math.max(0.4, Number(z.toFixed(3))));
  useEffect(() => { setZoomState(null); setMode("auto"); }, [sig, urlSig]);
  useEffect(() => {
    if (mode !== "auto" || zoomState !== null || pdfs.length > 0) return;
    let alive = true;
    void (async () => {
      const el = pageRef.current; const body = el?.querySelector<HTMLElement>(".exec-body");
      if (!el || !body) return;
      try { await document.fonts.ready; } catch { /* ignore */ }
      const imgs2 = Array.from(el.querySelectorAll("img"));
      await Promise.all(imgs2.map((im) => im.complete ? Promise.resolve() : new Promise<void>((res) => {
        im.addEventListener("load", () => res(), { once: true }); im.addEventListener("error", () => res(), { once: true });
      })));
      if (!alive) return;
      const cs = getComputedStyle(el);
      const cw = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const usable = 1120;
      el.style.minHeight = "0"; body.style.width = ""; body.style.zoom = "";
      let z = 1;
      for (let i = 0; i < 8; i++) {
        const total = el.scrollHeight;
        if (total <= usable) break;
        z = Math.max(0.4, z * Math.min(0.97, usable / total));
        body.style.zoom = String(z); body.style.width = `${cw / z}px`;
      }
      body.style.width = ""; body.style.zoom = ""; el.style.minHeight = "";
      if (alive) setZoomState({ z: clampZ(z), w: cw });
    })();
    return () => { alive = false; };
  }, [mode, zoomState, sig, urlSig]);
  const byKind = (k: Kind) => r.participants.filter((p) => p.kind === k).map((p) => p.name);
  const List = ({ t }: { t: string }) => <ul style={{ paddingRight: 18, listStyle: "disc", fontSize: "10.5pt", lineHeight: 1.9 }}>{toLines(t).map((x, i) => <li key={i}>{x}</li>)}</ul>;
  const rows: [string, string][] = [
    ["نوع التنفيذ", r.report_type], ["اسم التنفيذ", r.title], ["المنفذ", r.executor], ["التاريخ", r.exec_date ? `${hijri(r.exec_date)} — ${r.exec_date}` : ""],
    ["المكان", r.place], ["الفئة المستهدفة", r.audience], ["عدد المستفيدين", r.beneficiaries == null ? "" : ad(r.beneficiaries)],
  ];
  return (
    <div className={`exec-doc${imgs.length > 0 && imgs.length <= 2 ? " exec-compact" : ""}`} dir="rtl">
      <style>{`
        .exec-doc{color:var(--royal-700);background:var(--print-paper);-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .exec-page{width:210mm;min-height:297mm;padding:12mm 14mm 16mm;margin:0 auto;background:var(--print-paper);box-sizing:border-box}
        .exec-h2{color:${a};font-size:12.5pt;font-weight:800;border-right:4px solid ${b};padding-right:6px;margin:12px 0 6px;break-after:avoid}
        .exec-doc table{width:100%;border-collapse:collapse;font-size:10pt}
        .exec-doc th{background:${a};color:var(--print-paper);padding:5px;border:1px solid ${a};width:30%;text-align:right}
        .exec-doc td{border:1px solid var(--royal-500);padding:5px}
        .exec-imgs{display:grid;grid-template-columns:1fr 1fr;gap:6px}
        .exec-imgs figure{break-inside:avoid;margin:0;text-align:center}
        .exec-imgs img{width:100%;height:62mm;object-fit:cover;border:1px solid var(--royal-500);border-radius:4px}
        .exec-imgs figcaption{font-size:8.5pt;color:var(--royal-700)}
        .exec-compact .exec-page{padding:9mm 12mm 10mm}
        .exec-compact .exec-h2{font-size:11.5pt;margin:7px 0 4px}
        .exec-compact table{font-size:9.5pt}
        .exec-compact th,.exec-compact td{padding:3px 5px}
        .exec-compact ul{line-height:1.6 !important;font-size:10pt !important}
        .exec-compact .exec-imgs img{height:48mm}
        .exec-compact .exec-gallery{break-inside:avoid}
        .exec-fit-bar{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:50;display:flex;align-items:center;gap:8px;background:var(--print-paper);border:1px solid ${b};border-radius:999px;padding:6px 12px;box-shadow:0 6px 20px color-mix(in srgb,var(--royal-700) 18%,transparent);font-size:12px;font-weight:700;color:${a}}
        .exec-fit-bar button{border:1px solid var(--royal-500);border-radius:999px;padding:3px 10px;font-size:11px;font-weight:700;background:var(--royal-100);color:${a}}
        .exec-fit-bar button:disabled{opacity:.5}
        @media print{
          @page{size:A4 portrait;margin:0}
          .exec-fit-bar{display:none!important}
          body *{visibility:hidden}
          .exec-doc,.exec-doc *{visibility:visible}
          .exec-doc{position:absolute;inset:0 auto auto 0;width:100%}
          .exec-page{min-height:auto}
        }
      `}</style>
      <section ref={pageRef} className="exec-page">
        <div className="exec-body" data-school-stamp-target style={bodyStyle}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", borderBottom: `2px solid ${b}`, paddingBottom: 6, fontSize: "9.5pt" }}>
          <div style={{ lineHeight: 1.6 }}><div>المملكة العربية السعودية</div><div>وزارة التعليم</div><div style={{ fontWeight: 700 }}>{school.name}</div></div>
          <img src={moeLogo} alt="وزارة التعليم" style={{ height: 62 }} />
          <div style={{ textAlign: "left", lineHeight: 1.6 }}><div>العام الدراسي {r.academic_year}هـ</div><div>الفصل الدراسي {r.semester}</div></div>
        </div>
        <h1 style={{ textAlign: "center", color: a, fontSize: "17pt", fontWeight: 900, margin: "10px 0 2px" }}>{r.report_type || "تقرير تنفيذ"}</h1>
        <p style={{ textAlign: "center", fontSize: "12pt", fontWeight: 700, color: "var(--royal-700)", marginBottom: 8 }}>{r.title}</p>
        <table><tbody>{rows.filter(([, v]) => v).map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
        {r.intro.trim() && <><h2 className="exec-h2">المقدمة</h2><p style={{ whiteSpace: "pre-wrap", fontSize: "10.5pt", lineHeight: 1.9 }}>{r.intro}</p></>}
        {r.objectives.trim() && <><h2 className="exec-h2">الأهداف</h2><List t={r.objectives} /></>}
        {r.procedure.trim() && <><h2 className="exec-h2">آلية التنفيذ</h2><List t={r.procedure} /></>}
        {r.participants.length > 0 && <><h2 className="exec-h2">المشاركون والمستفيدون</h2>
          <table><tbody>{(Object.keys(KLabel) as Kind[]).map((k) => byKind(k).length ? <tr key={k}><th>{k === "manual" ? "آخرون" : k === "class" ? "الصفوف" : k === "teacher" ? "المعلمون" : "الطلاب"} ({ad(byKind(k).length)})</th><td>{byKind(k).join("، ")}</td></tr> : null)}</tbody></table></>}
        {r.results.trim() && <><h2 className="exec-h2">النتائج المتحققة</h2><List t={r.results} /></>}
        {r.recommendations.trim() && <><h2 className="exec-h2">التوصيات</h2><List t={r.recommendations} /></>}
        {imgs.length > 0 && <div className="exec-gallery"><h2 className="exec-h2">الصور والشواهد</h2>
          <div className="exec-imgs">{imgs.map((it) => <figure key={it.id}>{urls[it.path] && <img src={urls[it.path]} alt={it.caption || it.name} />}{it.caption && <figcaption>{it.caption}</figcaption>}</figure>)}</div></div>}
        {pdfs.map((it) => <div key={it.id} style={{ breakBefore: "page" }}><h2 className="exec-h2">{it.caption || it.name}</h2>{urls[it.path] && <PdfPages url={urls[it.path]!} title={it.caption || it.name} />}</div>)}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginTop: 26, fontSize: "10.5pt", textAlign: "center", breakInside: "avoid" }}>
          <div><p>المنفذ</p><p style={{ fontWeight: 800, marginTop: 6 }}>{r.executor || "................"}</p><p style={{ marginTop: 16 }}>التوقيع: ................</p></div>
          <div><p>مدير المدرسة</p><p style={{ fontWeight: 800, marginTop: 6 }}>{school.principal || "................"}</p><p style={{ marginTop: 16 }}>التوقيع: ................</p></div>
        </div>
        </div>
      </section>
      {interactive && pdfs.length === 0 && (
        <div className="exec-fit-bar" dir="rtl">
          <span>مقاس الطباعة {ad(String(Math.round(effZ * 100)))}٪</span>
          <button type="button" onClick={() => setMode(clampZ(effZ - 0.06))} disabled={!zoomState}>تصغير</button>
          <button type="button" onClick={() => setMode(clampZ(effZ + 0.06))} disabled={!zoomState}>تكبير</button>
          <button type="button" onClick={() => { setZoomState(null); setMode("auto"); }}>تلقائي</button>
        </div>
      )}
    </div>
  );
}
