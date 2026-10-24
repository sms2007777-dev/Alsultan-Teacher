import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { ArrowRight, BrainCircuit, FileUp, Loader2, Plus, Printer, Save, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { pdfToImages } from "@/lib/schedule-utils";
import { ar, hijri, todayIso } from "@/lib/accountability";
import { extractRemedialStudents, suggestRemedial, type RemStudent } from "@/lib/remedial-ai.functions";

export const Route = createFileRoute("/_authenticated/teacher-work_/remedial")({
  beforeLoad: ({ context }) => { if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" }); },
  head: () => ({
    meta: [
      { title: "الخطط العلاجية الذكية | منصة السلطان الذكية" },
      { name: "description", content: "خطط علاجية فردية لكل طالب مستخرجة من تحليل النتائج مع متابعة ولي الأمر والمدرسة." },
      { property: "og:title", content: "الخطط العلاجية الذكية | منصة السلطان الذكية" },
      { property: "og:description", content: "رفع تحليل النتائج وبناء خطة علاجية فردية قابلة للطباعة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RemedialPage,
});

type Action = { action: string; goal: string; duration: string; tool: string };
type Sign = { role: string; name: string; note: string; date: string };
type Data = {
  weaknesses: string[]; causes: string[]; actions: Action[];
  pre: string; post: string; max: string; mastery: string; next: string;
  home: string; parentNote: string; parentName: string; parentDate: string; school: Sign[];
};
type Plan = { id?: string; student_name: string; grade: string; subject: string; teacher_name: string; plan_date: string; term: string; data: Data };

const ROLES = ["معلم المادة", "الموجه الطلابي", "وكيل المدرسة", "مدير المدرسة"];
const MASTERY = ["لم يتقن", "متقن جزئيًا", "متقن", "متقن بتميز"];
const DEF_W = ["ضعف القراءة والفهم", "ضعف العمليات الحسابية", "ضعف الإملاء والكتابة", "ضعف حل المسائل", "ضعف التركيز والانتباه"];
const DEF_C = ["كثرة الغياب", "ضعف المتابعة المنزلية", "ضعف المهارات السابقة", "قلة الدافعية", "صعوبات تعلم"];
const termNow = () => (new Date().getMonth() >= 0 && new Date().getMonth() < 5 ? "الفصل الدراسي الثاني" : "الفصل الدراسي الأول");
const blankData = (): Data => ({ weaknesses: [], causes: [], actions: [], pre: "", post: "", max: "", mastery: "", next: "", home: "", parentNote: "", parentName: "", parentDate: "", school: ROLES.map((role) => ({ role, name: "", note: "", date: "" })) });
const blank = (teacher = ""): Plan => ({ student_name: "", grade: "", subject: "", teacher_name: teacher, plan_date: todayIso(), term: termNow(), data: blankData() });
const inp = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";
const LS = "sultan-remedial-options-v1";

function improvement(d: Data) {
  const a = Number(d.pre), b = Number(d.post), m = Number(d.max) || 0;
  if (d.pre === "" || d.post === "" || isNaN(a) || isNaN(b)) return null;
  if (m > 0) return Math.round(((b - a) / m) * 1000) / 10;
  return a > 0 ? Math.round(((b - a) / a) * 1000) / 10 : null;
}

// Reads student names/scores from Excel directly (no AI), so large class files never hit service limits.
async function parseExcelStudents(file: File): Promise<RemStudent[]> {
  const wb = XLSX.read(await file.arrayBuffer());
  const toN = (v: unknown) => { const s = String(v ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim(); return s !== "" && !isNaN(Number(s)) ? Number(s) : null; };
  for (const sn of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sn]!, { header: 1, blankrows: false });
    const hi = rows.findIndex((r) => r.some((c) => /اسم|الطالب/.test(String(c ?? ""))));
    if (hi < 0) continue;
    const h = rows[hi]!.map((c) => String(c ?? "").trim());
    const nameC = h.findIndex((c) => /اسم|الطالب/.test(c));
    let scoreC = h.findIndex((c) => /الدرجة|المجموع|النتيجة|الدرجه/.test(c) && !/العظمى|الكبرى/.test(c));
    const body = rows.slice(hi + 1).filter((r) => String(r[nameC] ?? "").trim().length > 2 && /[\u0600-\u06FFa-z]/i.test(String(r[nameC])));
    if (scoreC < 0) {
      const skip = (c: string) => /^م$|تسلسل|رقم|هوية|سجل|الصف|الفصل/.test(c);
      let last = -1;
      h.forEach((c, i) => { if (i !== nameC && !skip(c) && body.filter((r) => toN(r[i]) != null).length >= body.length * 0.6) last = i; });
      scoreC = last;
    }
    const maxC = h.findIndex((c) => /العظمى|الكبرى/.test(c));
    const out = body.map((r) => ({ name: String(r[nameC]).trim(), grade: "", subject: "", score: scoreC >= 0 ? toN(r[scoreC]) : null, max: maxC >= 0 ? toN(r[maxC]) : null, weaknesses: [] as string[] }));
    if (out.length) return out;
  }
  return [];
}

async function fileToInput(file: File) {
  if (/\.(xlsx|xls|csv)$/i.test(file.name)) {
    const wb = XLSX.read(await file.arrayBuffer());
    const text = wb.SheetNames.map((n) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n]!, { header: 1, blankrows: false }).map((r) => r.join(" | ")).join("\n")).join("\n\n");
    return { images: [], text: text.slice(0, 150_000) };
  }
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await (await import("@/lib/schedule-utils")).loadPdfjs();
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = "";
    for (let i = 1; i <= Math.min(doc.numPages, 12); i++) text += (await (await doc.getPage(i)).getTextContent()).items.map((it: any) => it.str).join(" ") + "\n";
    if (text.replace(/\s/g, "").length > 80) return { images: [], text: text.slice(0, 150_000) };
    return { images: await pdfToImages(file, 8), text: "" };
  }
  throw new Error("الصيغة غير مدعومة: ارفع Excel أو PDF");
}

function MultiPick({ label, value, options, onChange, onOptions }: { label: string; value: string[]; options: string[]; onChange: (v: string[]) => void; onOptions: (o: string[]) => void }) {
  const [add, setAdd] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const all = [...new Set([...options, ...value])];
  return (
    <div>
      <div className="mb-1 text-sm font-bold">{label}</div>
      <div className="no-print flex flex-wrap gap-1.5">
        {all.map((o) => {
          const on = value.includes(o);
          return (
            <span key={o} className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
              <button onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}>{o}</button>
              <button aria-label="تعديل" onClick={() => { setEdit(o); setAdd(o); }} className="opacity-70">✎</button>
              <button aria-label="حذف" onClick={() => { onOptions(options.filter((x) => x !== o)); onChange(value.filter((x) => x !== o)); }}><X className="h-3 w-3" /></button>
            </span>
          );
        })}
      </div>
      <div className="no-print mt-2 flex gap-2">
        <input value={add} onChange={(e) => setAdd(e.target.value)} placeholder={edit ? "عدّل البند ثم اضغط ✓" : "أضف بندًا…"} className={inp} />
        <button onClick={() => { const n = add.trim(); if (!n) return; if (edit) { onOptions(options.map((x) => (x === edit ? n : x))); onChange(value.map((x) => (x === edit ? n : x))); setEdit(null); setAdd(""); return; } onOptions([...new Set([...options, n])]); onChange([...new Set([...value, n])]); setAdd(""); }} className="h-10 rounded-lg border border-border px-3">{edit ? "✓" : <Plus className="h-4 w-4" />}</button>
      </div>
      <ul className="print-only list-disc pe-5 text-sm">{value.map((v) => <li key={v}>{v}</li>)}</ul>
    </div>
  );
}

function RemedialPage() {
  const extract = useServerFn(extractRemedialStudents);
  const suggest = useServerFn(suggestRemedial);
  const [list, setList] = useState<Plan[]>([]);
  const [cur, setCur] = useState<Plan | null>(null);
  const [teacher, setTeacher] = useState("");
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");
  const [del, setDel] = useState<string | null>(null);
  const [dir, setDir] = useState<{ teachers: { id: string; name: string }[]; asg: { teacher_id: string; subject: string; grade: string }[]; staff: { name: string; pos: string }[]; principal: string }>({ teachers: [], asg: [], staff: [], principal: "" });
  const [opts, setOpts] = useState<{ w: string[]; c: string[] }>({ w: DEF_W, c: DEF_C });

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from("remedial_options").select("weaknesses,causes").eq("id", 1).maybeSingle();
      const w = data?.weaknesses as string[] | undefined, c = data?.causes as string[] | undefined;
      if (w?.length && c?.length) { setOpts({ w, c }); return; }
      try { const o = JSON.parse(localStorage.getItem(LS) || "null"); if (o?.w && o?.c) setOpts(o); } catch { /* ignore */ }
    })();
  }, []);
  const saveOpts = (o: { w: string[]; c: string[] }) => {
    setOpts(o);
    void supabase.from("remedial_options").upsert({ id: 1, weaknesses: o.w, causes: o.c, updated_at: new Date().toISOString() }).then(({ error }) => { if (error) toast.error("تعذر حفظ القوائم: " + error.message); });
  };

  const load = async () => {
    const { data } = await supabase.from("remedial_plans").select("*").order("created_at", { ascending: false }).limit(500);
    setList(((data ?? []) as any[]).map((r) => ({ ...r, data: { ...blankData(), ...(r.data ?? {}) } })));
  };
  useEffect(() => {
    void load();
    void Promise.all([
      supabase.from("teachers").select("id,full_name").order("full_name"),
      supabase.from("teacher_assignments").select("teacher_id,subject,grade"),
      supabase.from("staff").select("full_name,position").eq("is_active", true),
      supabase.from("school_profile").select("principal_name").maybeSingle(),
    ]).then(([t, a, st, sp]) => setDir({ teachers: (t.data ?? []).map((x) => ({ id: x.id, name: x.full_name })), asg: (a.data ?? []) as any, staff: (st.data ?? []).map((x) => ({ name: x.full_name, pos: x.position })), principal: sp.data?.principal_name ?? "" }));
    void (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: t } = await supabase.from("teachers").select("full_name").eq("user_id", u.user.id).maybeSingle();
      setTeacher(t?.full_name ?? "");
    })();
  }, []);

  const set = (p: Partial<Plan>) => setCur((c) => (c ? { ...c, ...p } : c));
  const setD = (p: Partial<Data>) => setCur((c) => (c ? { ...c, data: { ...c.data, ...p } } : c));

  const onFile = async (file?: File) => {
    if (!file) return;
    setBusy("file");
    try {
      const local = /\.(xlsx|xls|csv)$/i.test(file.name) ? await parseExcelStudents(file) : [];
      const { students } = local.length ? { students: local } : await extract({ data: await fileToInput(file) });
      const { data: u } = await supabase.auth.getUser();
      const rows = students.map((s: RemStudent) => ({
        student_name: s.name, grade: s.grade, subject: s.subject, teacher_name: teacher, plan_date: todayIso(), term: termNow(), created_by: u.user!.id,
        data: { ...blankData(), weaknesses: s.weaknesses, pre: s.score == null ? "" : String(s.score), max: s.max == null ? "" : String(s.max) } as never,
      }));
      const { error } = await supabase.from("remedial_plans").insert(rows);
      if (error) throw error;
      toast.success(`أُنشئت ${ar(rows.length)} خطة علاجية`);
      await load();
    } catch (e: any) { toast.error(e?.message ?? "تعذّر قراءة الملف"); } finally { setBusy(""); }
  };

  const gen = async () => {
    if (!cur) return;
    if (!cur.data.weaknesses.length) { toast.error("حدد مظاهر الضعف أولًا"); return; }
    setBusy("ai");
    try {
      const s = await suggest({ data: { subject: cur.subject, grade: cur.grade, weaknesses: cur.data.weaknesses } });
      setD({ causes: [...new Set([...cur.data.causes, ...s.causes])], actions: [...cur.data.actions, ...s.actions], home: cur.data.home || s.home.join("\n"), next: cur.data.next || s.next });
      toast.success("أُضيفت المقترحات، راجعها قبل الحفظ");
    } catch (e: any) { toast.error(e?.message ?? "تعذّر التوليد"); } finally { setBusy(""); }
  };

  const save = async () => {
    if (!cur) return false;
    if (!cur.student_name.trim()) { toast.error("اكتب اسم الطالب"); return false; }
    setBusy("save");
    const body = { student_name: cur.student_name.trim(), grade: cur.grade, subject: cur.subject, teacher_name: cur.teacher_name, plan_date: cur.plan_date, term: cur.term, data: { ...cur.data, school: cur.data.school.map((x) => ({ ...x, name: x.name || (x.role === "معلم المادة" ? cur.teacher_name : x.role === "مدير المدرسة" ? dir.principal : "") })) } as never };
    const res = cur.id ? await supabase.from("remedial_plans").update(body).eq("id", cur.id).select("id").single() : await supabase.from("remedial_plans").insert(body).select("id").single();
    setBusy("");
    if (res.error) { toast.error("تعذّر الحفظ: " + res.error.message); return false; }
    set({ id: res.data.id });
    toast.success("تم حفظ الخطة");
    await load();
    return true;
  };
  const remove = async (id: string) => {
    if (del !== id) { setDel(id); toast("اضغط حذف مرة أخرى للتأكيد"); return; }
    setDel(null);
    const { error } = await supabase.from("remedial_plans").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("حُذفت"); if (cur?.id === id) setCur(null); await load();
  };

  const style = <style>{`@media print{@page{size:A4 portrait;margin:9mm}body{background:#fff!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.no-print{display:none!important}.print-only{display:block!important}.rp-print{padding:0!important;max-width:none!important;font-size:10.5pt}.rp-print section{border:1px solid #333!important;box-shadow:none!important;break-inside:avoid;padding:6px 8px!important;margin-bottom:6px!important}.rp-print table{width:100%;border-collapse:collapse;font-size:9.5pt}.rp-print th,.rp-print td{border:1px solid #333;padding:3px 4px}tr{break-inside:avoid}input,textarea,select{border:none!important;background:transparent!important;resize:none;padding:0!important;height:auto!important;appearance:none}}.print-only{display:none}`}</style>;

  const header = (
    <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5">
        <Link to="/teacher-work" className="grid h-10 w-10 place-items-center rounded-lg border border-border" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
        <div className="text-sm text-muted-foreground">أعمال المعلم / <span className="font-medium text-foreground">الخطط العلاجية الذكية</span></div>
      </div>
    </header>
  );

  if (!cur) {
    const shown = list.filter((p) => !q.trim() || `${p.student_name} ${p.subject} ${p.grade}`.includes(q.trim()));
    return (
      <div className="min-h-screen bg-background" dir="rtl">
        {header}
        <main className="mx-auto max-w-5xl space-y-4 px-5 py-6">
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground">
              {busy === "file" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} رفع تحليل النتائج (PDF / Excel)
              <input type="file" hidden accept=".pdf,.xlsx,.xls,.csv" disabled={!!busy} onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <button onClick={() => setCur(blank(teacher))} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-4 text-sm font-bold"><Plus className="h-4 w-4" /> خطة يدوية</button>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث باسم الطالب أو المادة…" className={`${inp} ms-auto max-w-xs`} />
          </div>
          <p className="text-xs text-muted-foreground">تُستخرج أسماء الطلاب ودرجاتهم ومواطن ضعفهم كما وردت في الملف فقط، ثم تُنشأ خطة لكل طالب قابلة للتعديل.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {shown.map((p) => { const im = improvement(p.data); return (
              <div key={p.id} className="rounded-xl border border-border bg-card p-4">
                <div className="font-bold">{p.student_name}</div>
                <div className="mt-1 text-xs text-muted-foreground">{[p.grade, p.subject, p.teacher_name].filter(Boolean).join(" · ") || "—"}</div>
                <div className="mt-2 text-xs">مظاهر الضعف: {p.data.weaknesses.join("، ") || "—"}</div>
                <div className="text-xs">التحسن: {im == null ? "—" : `${ar(im)}٪`}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={() => setCur(p)} className="h-9 rounded-lg border border-border px-3 text-xs font-bold">فتح وتعديل</button>
                  <button onClick={() => { setCur(p); setTimeout(printPage, 400); }} className="inline-flex h-9 items-center gap-1 rounded-lg border border-border px-3 text-xs font-bold"><Printer className="h-3.5 w-3.5" /> طباعة</button>
                  <button onClick={() => remove(p.id!)} className={`inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-xs font-bold ${del === p.id ? "border-destructive bg-destructive text-destructive-foreground" : "border-destructive/40 text-destructive"}`}><Trash2 className="h-3.5 w-3.5" /> {del === p.id ? "تأكيد الحذف" : "حذف"}</button>
                </div>
              </div>); })}
            {!shown.length && <div className="rounded-xl border border-border p-6 text-center text-muted-foreground sm:col-span-2">لا توجد خطط بعد</div>}
          </div>
        </main>
      </div>
    );
  }

  const d = cur.data;
  const im = improvement(d);
  const sec = "rounded-xl border border-border bg-card p-4 space-y-3";
  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {style}{header}
      <main className="rp-print mx-auto max-w-5xl space-y-4 px-5 py-6">
        <div className="print-only"><PrintHeader title="خطة علاجية فردية" /></div>
        <div className="no-print flex flex-wrap gap-2">
          <button onClick={() => setCur(null)} className="h-10 rounded-lg border border-border px-3 text-sm">رجوع للقائمة</button>
          <button onClick={gen} disabled={!!busy} className="inline-flex h-10 items-center gap-2 rounded-lg border border-gold/60 bg-gold/10 px-3 text-sm font-bold">{busy === "ai" ? <Loader2 className="h-4 w-4 animate-spin" /> : <BrainCircuit className="h-4 w-4" />} اقتراح الأسباب والإجراءات بالذكاء</button>
          <button onClick={save} disabled={!!busy} className="ms-auto inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground">{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ</button>
          <button onClick={async () => { if (await save()) setTimeout(printPage, 150); }} disabled={!!busy} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-4 text-sm font-bold"><Printer className="h-4 w-4" /> حفظ وطباعة / PDF</button>
        </div>

        <section className={sec}>
          <h3 className="font-bold">البيانات الأساسية</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs">اسم الطالب<input value={cur.student_name} onChange={(e) => set({ student_name: e.target.value })} className={inp} /></label>
            {(() => {
              const tid = dir.teachers.find((t) => t.name === cur.teacher_name)?.id;
              const mine = tid ? dir.asg.filter((a) => a.teacher_id === tid) : dir.asg;
              const u = (xs: string[]) => [...new Set(xs.filter(Boolean))];
              const lists: [keyof Plan & string, string, string[]][] = [
                ["teacher_name", "المعلم", dir.teachers.map((t) => t.name)],
                ["subject", "المادة", u(mine.map((a) => a.subject))],
                ["grade", "الصف", u(mine.filter((a) => !cur.subject || a.subject === cur.subject).map((a) => a.grade))],
                ["term", "الفترة الدراسية", ["الفصل الدراسي الأول", "الفصل الدراسي الثاني", "الفصل الدراسي الثالث"]],
              ];
              return lists.map(([k, l, opts]) => { const v = String(cur[k] ?? ""); return (
                <label key={k} className="text-xs">{l}<select value={v} onChange={(e) => set({ [k]: e.target.value } as Partial<Plan>)} className={inp}><option value="">— اختر —</option>{v && !opts.includes(v) && <option>{v}</option>}{opts.map((o) => <option key={o}>{o}</option>)}</select></label>); });
            })()}
            <label className="text-xs">التاريخ<input type="date" value={cur.plan_date} onChange={(e) => set({ plan_date: e.target.value })} className={`${inp} no-print`} /><div className="print-only text-sm">{hijri(cur.plan_date)}</div></label>
          </div>
        </section>

        <section className={`${sec} grid gap-4 sm:grid-cols-2`}>
          <MultiPick label="مظاهر الضعف" value={d.weaknesses} options={opts.w} onChange={(v) => setD({ weaknesses: v })} onOptions={(w) => saveOpts({ ...opts, w })} />
          <MultiPick label="أسباب الضعف" value={d.causes} options={opts.c} onChange={(v) => setD({ causes: v })} onOptions={(c) => saveOpts({ ...opts, c })} />
        </section>

        <section className={sec}>
          <div className="flex items-center"><h3 className="font-bold">الإجراءات العلاجية</h3><button onClick={() => setD({ actions: [...d.actions, { action: "", goal: "", duration: "", tool: "" }] })} className="no-print ms-auto inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs"><Plus className="h-3.5 w-3.5" /> إجراء</button></div>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="bg-muted/50"><th className="p-1">م</th><th className="p-1">الإجراء</th><th className="p-1">الهدف</th><th className="p-1">المدة</th><th className="p-1">أداة القياس</th><th className="no-print"></th></tr></thead>
            <tbody>{d.actions.map((a, i) => (
              <tr key={i} className="border-t border-border">
                <td className="p-1 text-center">{ar(i + 1)}</td>
                {(["action", "goal", "duration", "tool"] as const).map((k) => <td key={k} className="p-1"><textarea rows={2} value={a[k]} onChange={(e) => setD({ actions: d.actions.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} className="w-full rounded border border-input bg-background p-1 text-sm" /></td>)}
                <td className="no-print"><button onClick={() => setD({ actions: d.actions.filter((_, j) => j !== i) })} className="text-destructive"><Trash2 className="h-4 w-4" /></button></td>
              </tr>))}</tbody>
          </table></div>
        </section>

        <section className={sec}>
          <h3 className="font-bold">قياس التحسن</h3>
          <div className="grid gap-2 sm:grid-cols-5">
            <label className="text-xs">المستوى القبلي<input value={d.pre} onChange={(e) => setD({ pre: e.target.value })} className={inp} /></label>
            <label className="text-xs">المستوى البعدي<input value={d.post} onChange={(e) => setD({ post: e.target.value })} className={inp} /></label>
            <label className="text-xs">الدرجة العظمى<input value={d.max} onChange={(e) => setD({ max: e.target.value })} className={inp} /></label>
            <div className="text-xs">نسبة التحسن<div className="flex h-10 items-center font-bold">{im == null ? "—" : `${ar(im)}٪`}</div></div>
            <label className="text-xs">مستوى الإتقان<select value={d.mastery} onChange={(e) => setD({ mastery: e.target.value })} className={inp}><option value="">—</option>{MASTERY.map((m) => <option key={m}>{m}</option>)}</select></label>
          </div>
          <label className="block text-xs">التوصية التالية<textarea rows={2} value={d.next} onChange={(e) => setD({ next: e.target.value })} className="w-full rounded-lg border border-input bg-background p-2 text-sm" /></label>
        </section>

        <section className={sec}>
          <h3 className="font-bold">متابعة ولي الأمر</h3>
          <label className="block text-xs">الإجراءات المنزلية<textarea rows={3} value={d.home} onChange={(e) => setD({ home: e.target.value })} className="w-full rounded-lg border border-input bg-background p-2 text-sm" /></label>
          <label className="block text-xs">ملاحظات ولي الأمر<textarea rows={2} value={d.parentNote} onChange={(e) => setD({ parentNote: e.target.value })} className="w-full rounded-lg border border-input bg-background p-2 text-sm" /></label>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs">اسم ولي الأمر<input value={d.parentName} onChange={(e) => setD({ parentName: e.target.value })} className={inp} /></label>
            <div className="text-xs">التوقيع<div className="h-10 border-b border-dashed border-border" /></div>
            <label className="text-xs">تاريخ إرسال الاستمارة<input type="date" value={d.parentDate} onChange={(e) => setD({ parentDate: e.target.value })} className={`${inp} no-print`} /><div className="print-only text-sm">{d.parentDate ? hijri(d.parentDate) : "……/……/……"}</div></label>
          </div>
        </section>

        <section className={sec}>
          <h3 className="font-bold">متابعة المدرسة</h3>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="bg-muted/50"><th className="p-1">الصفة</th><th className="p-1">الاسم</th><th className="p-1">الملاحظات</th><th className="p-1">التوقيع</th><th className="p-1">التاريخ</th></tr></thead>
            <tbody>{d.school.map((s, i) => {
              const up = (p: Partial<Sign>) => setD({ school: d.school.map((x, j) => (j === i ? { ...x, ...p } : x)) });
              return (
                <tr key={i} className="border-t border-border">
                  <td className="p-1 font-medium whitespace-nowrap">{s.role}</td>
                  <td className="p-1">{(() => { const opts = s.role === "معلم المادة" ? dir.teachers.map((t) => t.name) : s.role === "مدير المدرسة" ? [dir.principal].filter(Boolean) : dir.staff.filter((x) => (s.role === "الموجه الطلابي" ? /موجه/ : /وكيل/).test(x.pos)).map((x) => x.name); const v = s.name || (s.role === "معلم المادة" ? cur.teacher_name : s.role === "مدير المدرسة" ? dir.principal : ""); return <select value={v} onChange={(e) => up({ name: e.target.value })} className={inp}><option value="">— اختر —</option>{v && !opts.includes(v) && <option>{v}</option>}{opts.map((o) => <option key={o}>{o}</option>)}</select>; })()}</td>
                  <td className="p-1"><input value={s.note} onChange={(e) => up({ note: e.target.value })} className={inp} /></td>
                  <td className="p-1 min-w-20"></td>
                  <td className="p-1"><input type="date" value={s.date} onChange={(e) => up({ date: e.target.value })} className={`${inp} no-print`} /><span className="print-only">{s.date ? hijri(s.date) : ""}</span></td>
                </tr>);
            })}</tbody>
          </table></div>
        </section>
      </main>
    </div>
  );
}
