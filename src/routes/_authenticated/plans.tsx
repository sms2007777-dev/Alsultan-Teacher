import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Printer, ChevronLeft, Eye, FileUp, Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { IconPlans } from "@/components/sultan-icons";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { AcademicWeeklyPlan, type WeeklyData } from "@/components/academic-weekly-plan";
import { ResultImprovementPlan, blankResultData } from "@/components/result-improvement-plan";

export const Route = createFileRoute("/_authenticated/plans")({
  beforeLoad: async ({ context }) => {
    if (context.isAdmin) return { myCats: null as string[] | null };
    const { data } = await supabase.rpc("my_plan_categories");
    const myCats = (data as string[] | null) ?? [];
    if (!myCats.length) throw redirect({ to: "/dashboard" });
    return { myCats };
  },
  head: () => ({
    meta: [
      { title: "الخطط والمتابعة | منصة السلطان الذكية" },
      { name: "description", content: "خطط المدرسة وبنودها ومتابعة حالة إنجاز كل بند." },
      { property: "og:title", content: "الخطط والمتابعة | منصة السلطان الذكية" },
      { property: "og:description", content: "رفع الخطط ومتابعة إنجاز بنودها بسهولة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlansPage,
});

type Status = "done" | "progress" | "not";
type Item = { id: string; text: string; status: Status | null };
type Plan = { id: string; category: string; title: string; file_path: string | null; file_name: string; items: Item[]; created_at: string; weekly_data?: unknown; result_data?: unknown };

const CATS: { code: string; name: string; multi?: boolean; hint?: string }[] = [
  { code: "principal", name: "خطة مدير المدرسة" },
  { code: "improvement", name: "خطط التحسين", multi: true, hint: "خطة التحسين وخطة تحسين نواتج التعلم (نافس)" },
  { code: "operational", name: "الخطة التشغيلية", multi: true, hint: "الخطة التشغيلية للمدرسة: الأهداف والمبادرات ونواتج التعلم" },
  { code: "academic", name: "خطة وكيل الشؤون التعليمية" },
  { code: "students", name: "خطة وكيل شؤون الطلاب" },
  { code: "school", name: "خطة وكيل الشؤون المدرسية" },
  { code: "counselor", name: "خطة الموجه الطلابي" },
  { code: "activity", name: "خطة رائد النشاط" },
  { code: "health", name: "خطة الموجه الصحي" },
  { code: "safety", name: "خطة الأمن والسلامة" },
  { code: "other", name: "خطط أخرى", multi: true, hint: "عدد غير محدود مع عنوان قابل للتعديل" },
];
const ST: Record<Status, { label: string; dot: string; on: string }> = {
  done: { label: "منجز", dot: "bg-success", on: "border-success bg-success/15 text-success" },
  progress: { label: "جاري المتابعة", dot: "bg-gold", on: "border-gold bg-gold/15 text-gold" },
  not: { label: "غير منجز", dot: "bg-destructive", on: "border-destructive bg-destructive/15 text-destructive" },
};
const ad = (n: number) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
const pct = (items: Item[]) => items.length ? Math.round(items.reduce((a, i) => a + (i.status === "done" ? 100 : i.status === "progress" ? 50 : 0), 0) / items.length) : 0;

function PlansPage() {
  const { myCats } = Route.useRouteContext();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [cat, setCat] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = async () => {
    const { data, error } = await supabase.from("school_plans").select("*").order("created_at");
    if (error) toast.error("تعذّر تحميل الخطط");
    setPlans((data ?? []).map((p) => ({ ...p, items: (p.items as unknown as Item[]) ?? [] })));
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const create = async (category: string, title: string, fromResult = false) => {
    const { data, error } = await supabase.from("school_plans").insert({ category, title, ...(fromResult ? { result_data: blankResultData() as never } : {}) }).select("*").single();
    if (error || !data) { toast.error("تعذّر إنشاء الخطة"); return null; }
    const p = { ...data, items: [] as Item[] };
    setPlans((l) => [...l, p]);
    return p;
  };

  const openCat = async (c: (typeof CATS)[number]) => {
    if (c.multi) { setCat(c.code); return; }
    const p = plans.find((x) => x.category === c.code) ?? await create(c.code, c.name);
    if (p) { setCat(c.code); setOpenId(p.id); }
  };

  const current = plans.find((p) => p.id === openId);
  const catInfo = CATS.find((c) => c.code === cat);
  // غير المشرف يرى خطة وظيفته فقط
  const visibleCats = myCats ? CATS.filter((c) => myCats.includes(c.code)) : CATS;
  const mine = !!myCats;

  if (current?.category === "academic" || current?.category === "school" || current?.category === "students") return <AcademicWeeklyPlan key={current.id} plan={current} variant={current.category === "school" ? "school" : current.category === "students" ? "students" : "academic"}
    onBack={() => { setOpenId(null); setCat(null); }}
    onSaved={(data: WeeklyData) => setPlans((list) => list.map((p) => p.id === current.id ? { ...p, weekly_data: data } : p))} />;

  if (current?.result_data) return <ResultImprovementPlan key={current.id} plan={current} onBack={() => setOpenId(null)}
    onSaved={(data, items) => setPlans((l) => l.map((p) => p.id === current.id ? { ...p, result_data: data, items: items as Item[] } : p))} />;

  if (current) return <PlanEditor key={current.id} plan={current} multi={!!catInfo?.multi}
    onBack={() => { setOpenId(null); if (!catInfo?.multi) setCat(null); }}
    onSaved={(p) => setPlans((l) => l.map((x) => x.id === p.id ? p : x))}
    onDeleted={(id) => { setPlans((l) => l.filter((x) => x.id !== id)); setOpenId(null); }} />;

  return (
    <div dir="rtl" className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex items-center gap-3">
        {cat
          ? <button onClick={() => setCat(null)} className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></button>
          : <Link to="/dashboard" className="rounded-lg border border-border p-2 hover:border-primary" aria-label="الرئيسية"><ArrowRight className="h-4 w-4" /></Link>}
        <div className="section-nav-glyph h-11 w-11"><IconPlans className="h-6 w-6" /></div>
        <div>
          <h1 className="text-2xl font-extrabold">{catInfo ? catInfo.name : "الخطط والمتابعة"}</h1>
          <p className="text-xs text-muted-foreground">{catInfo?.hint ?? (mine ? "خطتك حسب وظيفتك في المدرسة" : "خطط المدرسة ومتابعة إنجاز بنودها")}</p>
        </div>
      </div>

      {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        : !cat ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleCats.map((c) => {
              const list = plans.filter((p) => p.category === c.code);
              const items = list.flatMap((p) => p.items);
              return (
                <button key={c.code} onClick={() => void openCat(c)} className="section-nav-card group min-h-0 p-4 text-right">
                  <div className="section-nav-glyph h-10 w-10"><IconPlans className="h-5 w-5" /></div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-extrabold leading-7">{c.name}</h3>
                    <p className="text-xs text-muted-foreground">
                      {c.multi ? `${ad(list.length)} خطة · ` : ""}{ad(items.length)} بند{items.length ? ` · إنجاز ${ad(pct(items))}٪` : ""}
                    </p>
                  </div>
                  <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              );
            })}
          </div>
        ) : catInfo ? (
          <MultiList cat={catInfo} plans={plans.filter((p) => p.category === cat)} onOpen={setOpenId}
            onCreate={async (t, r) => { const p = await create(cat, t, r); if (p) setOpenId(p.id); }} />
        ) : null}
    </div>
  );
}

function MultiList({ cat, plans, onOpen, onCreate }: { cat: (typeof CATS)[number]; plans: Plan[]; onOpen: (id: string) => void; onCreate: (t: string, fromResult?: boolean) => void }) {
  const [title, setTitle] = useState("");
  const presets = cat.code === "improvement" ? ["خطة التحسين", "خطة تحسين نواتج التعلم (نافس)"] : cat.code === "operational" ? ["الخطة التشغيلية للعام الدراسي 1448هـ"] : [];
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-2 text-sm font-bold">إضافة خطة جديدة</div>
        {presets.length > 0 && <div className="mb-2 flex flex-wrap gap-2">{presets.map((p) => (
          <button key={p} onClick={() => onCreate(p)} className="inline-flex items-center gap-1 rounded-lg border border-primary/40 px-3 py-1.5 text-sm text-primary hover:bg-primary/10"><Plus className="h-4 w-4" />{p}</button>
        ))}</div>}
        {cat.code === "improvement" && <button onClick={() => onCreate("خطة تحسين من نتيجة", true)} className="mb-3 flex w-full items-center gap-3 rounded-xl border border-gold/60 bg-gold/10 p-3 text-right hover:bg-gold/15">
          <FileUp className="h-6 w-6 shrink-0 text-gold" />
          <span><b className="block text-sm">خطة تحسين من نتيجة (PDF)</b><span className="text-xs text-muted-foreground">ارفع نتيجة التقويم المدرسي أو أي نتيجة، فتُشخَّص وتُبنى لها خطة تحسين مبدعة مع قياس الأثر</span></span>
        </button>}
        <div className="flex gap-2">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان الخطة" className="h-10 flex-1 rounded-lg border border-input bg-background px-3 text-sm" />
          <button disabled={!title.trim()} onClick={() => { onCreate(title.trim()); setTitle(""); }} className="inline-flex items-center gap-1 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50"><Plus className="h-4 w-4" />إضافة</button>
        </div>
      </div>
      {plans.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">لا توجد خطط بعد.</p> : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {plans.map((p) => (
            <button key={p.id} onClick={() => onOpen(p.id)} className="section-nav-card group min-h-0 p-4 text-right">
              <div className="section-nav-glyph h-10 w-10"><IconPlans className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-extrabold">{p.title || "بدون عنوان"}</h3>
                <p className="text-xs text-muted-foreground">{ad(p.items.length)} بند · إنجاز {ad(pct(p.items))}٪{p.file_name ? " · مرفق PDF" : ""}</p>
              </div>
              <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PlanEditor({ plan, multi, onBack, onSaved, onDeleted }: { plan: Plan; multi: boolean; onBack: () => void; onSaved: (p: Plan) => void; onDeleted: (id: string) => void }) {
  const [title, setTitle] = useState(plan.title);
  const [items, setItems] = useState<Item[]>(plan.items);
  const [file, setFile] = useState({ path: plan.file_path, name: plan.file_name });
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const dirty = title !== plan.title || JSON.stringify(items) !== JSON.stringify(plan.items);

  const counts = useMemo(() => ({
    done: items.filter((i) => i.status === "done").length,
    progress: items.filter((i) => i.status === "progress").length,
    not: items.filter((i) => i.status === "not").length,
  }), [items]);

  const save = async (patch?: Partial<Plan>) => {
    setSaving(true);
    const row = { title: title.trim(), items: items as never, file_path: file.path, file_name: file.name, updated_at: new Date().toISOString(), ...patch } as never;
    const { error } = await supabase.from("school_plans").update(row).eq("id", plan.id);
    setSaving(false);
    if (error) { toast.error("تعذّر الحفظ"); return; }
    onSaved({ ...plan, title: title.trim(), items, file_path: file.path, file_name: file.name, ...patch });
    if (!patch) toast.success("تم الحفظ");
  };

  const addItems = () => {
    const lines = draft.split("\n").map((l) => l.replace(/^[\s\d\u0660-\u0669\-–•.)(]+/, "").trim()).filter(Boolean);
    if (!lines.length) return;
    setItems((l) => [...l, ...lines.map((text) => ({ id: crypto.randomUUID(), text, status: null }))]);
    setDraft("");
  };

  const upload = async (f: File) => {
    if (f.type !== "application/pdf") { toast.error("ارفع ملف PDF فقط"); return; }
    setUploading(true);
    const path = `${plan.id}/${crypto.randomUUID()}.pdf`;
    const { error } = await supabase.storage.from("school-plans").upload(path, f, { contentType: "application/pdf" });
    if (error) { setUploading(false); toast.error("تعذّر رفع الملف"); return; }
    if (file.path) void supabase.storage.from("school-plans").remove([file.path]);
    setFile({ path, name: f.name });
    await save({ file_path: path, file_name: f.name });
    setUploading(false);
    toast.success("تم رفع الملف");
  };

  const viewFile = async () => {
    if (!file.path) return;
    const w = window.open("", "_blank");
    const { data } = await supabase.storage.from("school-plans").createSignedUrl(file.path, 600);
    if (data?.signedUrl) { if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl; } else { w?.close(); toast.error("تعذّر فتح الملف"); }
  };

  const remove = async () => {
    if (!confirm("حذف هذه الخطة نهائيًا؟")) return;
    if (file.path) await supabase.storage.from("school-plans").remove([file.path]);
    const { error } = await supabase.from("school_plans").delete().eq("id", plan.id);
    if (error) { toast.error("تعذّر الحذف"); return; }
    onDeleted(plan.id);
  };

  const back = () => { if (dirty && !confirm("لديك تعديلات غير محفوظة. الخروج دون حفظ؟")) return; onBack(); };

  return (<>
    <style>{`@media print{@page{size:A4 portrait;margin:10mm}.plan-screen{display:none!important}.plan-print{display:block!important;background:#fff;color:#000}
      .plan-print table{width:100%;border-collapse:collapse;font-size:10pt}.plan-print th,.plan-print td{border:1px solid #777;padding:4px 6px;text-align:right}
      .plan-print th{background:#e8eef8!important;color:#173c78;-webkit-print-color-adjust:exact;print-color-adjust:exact}.plan-print tr{break-inside:avoid}.plan-print thead{display:table-header-group}}`}</style>
    <section className="plan-print hidden" dir="rtl">
      <PrintHeader title={title || plan.title} sub={`عدد البنود: ${ad(items.length)} · منجز: ${ad(counts.done)} · جاري المتابعة: ${ad(counts.progress)} · غير منجز: ${ad(counts.not)} · نسبة الإنجاز: ${ad(pct(items))}٪`} />
      <table><thead><tr><th style={{ width: "7%", textAlign: "center" }}>م</th><th>البند</th><th style={{ width: "18%", textAlign: "center" }}>حالة الإنجاز</th></tr></thead>
        <tbody>{items.map((it, i) => <tr key={it.id}><td style={{ textAlign: "center" }}>{ad(i + 1)}</td><td>{it.text}</td><td style={{ textAlign: "center", fontWeight: 700 }}>{it.status ? ST[it.status].label : "—"}</td></tr>)}</tbody></table>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "12mm", fontWeight: 700, color: "#173c78" }}><span>المسؤول عن الخطة: ....................</span><span>مدير المدرسة: ....................</span></div>
    </section>
    <div dir="rtl" className="plan-screen mx-auto max-w-4xl px-4 py-6 pb-28 sm:px-6">
      <div className="mb-5 flex items-center gap-3">
        <button onClick={back} className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></button>
        {multi
          ? <input value={title} onChange={(e) => setTitle(e.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-lg font-extrabold" aria-label="عنوان الخطة" />
          : <h1 className="flex-1 text-2xl font-extrabold">{plan.title}</h1>}
        <button onClick={() => printPage()} disabled={!items.length} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm text-primary hover:border-primary disabled:opacity-50"><Printer className="h-4 w-4" />طباعة</button>
        {multi && <button onClick={() => void remove()} className="rounded-lg border border-border p-2 text-destructive hover:border-destructive" aria-label="حذف الخطة"><Trash2 className="h-4 w-4" /></button>}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-3 text-center"><div className="text-2xl font-extrabold text-primary">{ad(pct(items))}٪</div><div className="text-xs text-muted-foreground">نسبة الإنجاز</div></div>
        {(Object.keys(ST) as Status[]).map((s) => (
          <div key={s} className="rounded-xl border border-border bg-card p-3 text-center"><div className="text-2xl font-extrabold">{ad(counts[s])}</div><div className="flex items-center justify-center gap-1 text-xs text-muted-foreground"><span className={`h-2 w-2 rounded-full ${ST[s].dot}`} />{ST[s].label}</div></div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
        <FileUp className="h-5 w-5 text-primary" />
        <span className="min-w-0 flex-1 truncate text-sm">{file.name || "لم يُرفع ملف PDF بعد"}</span>
        {file.path && <button onClick={() => void viewFile()} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm hover:border-primary"><Eye className="h-4 w-4" />عرض</button>}
        <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground">
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}{file.path ? "استبدال" : "رفع PDF"}
          <input type="file" accept="application/pdf" className="hidden" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        </label>
      </div>

      {items.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold">تحديد الكل:</span>
          {(Object.keys(ST) as Status[]).map((s) => (
            <button key={s} onClick={() => setItems((l) => l.map((i) => ({ ...i, status: s })))} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${ST[s].on}`}><span className={`h-2 w-2 rounded-full ${ST[s].dot}`} />{ST[s].label}</button>
          ))}
          <button onClick={() => setItems((l) => l.map((i) => ({ ...i, status: null })))} className="rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground">مسح الحالات</button>
        </div>
      )}

      <ol className="space-y-2">
        {items.map((it, idx) => (
          <li key={it.id} className="rounded-xl border border-border bg-card p-3">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{ad(idx + 1)}</span>
              {editing === it.id ? (
                <textarea autoFocus defaultValue={it.text} rows={2} className="min-w-0 flex-1 rounded-lg border border-input bg-background p-2 text-sm"
                  onBlur={(e) => { const v = e.target.value.trim(); if (v) setItems((l) => l.map((x) => x.id === it.id ? { ...x, text: v } : x)); setEditing(null); }} />
              ) : <p className="min-w-0 flex-1 text-sm leading-6">{it.text}</p>}
              <button onClick={() => setEditing(editing === it.id ? null : it.id)} className="rounded-md p-1.5 text-muted-foreground hover:text-primary" aria-label="تعديل البند">{editing === it.id ? <Check className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}</button>
              <button onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))} className="rounded-md p-1.5 text-muted-foreground hover:text-destructive" aria-label="حذف البند"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 pr-8">
              {(Object.keys(ST) as Status[]).map((s) => (
                <button key={s} onClick={() => setItems((l) => l.map((x) => x.id === it.id ? { ...x, status: x.status === s ? null : s } : x))}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${it.status === s ? ST[s].on + " font-bold" : "border-border text-muted-foreground hover:border-primary/40"}`}>
                  <span className={`h-2 w-2 rounded-full ${ST[s].dot}`} />{ST[s].label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-4 rounded-xl border border-dashed border-border bg-card p-3">
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} placeholder="اكتب بندًا جديدًا، أو الصق عدة بنود (كل سطر بند)" className="w-full rounded-lg border border-input bg-background p-2 text-sm" />
        <button onClick={addItems} disabled={!draft.trim()} className="mt-2 inline-flex items-center gap-1 rounded-lg border border-primary/40 px-3 py-1.5 text-sm text-primary hover:bg-primary/10 disabled:opacity-50"><Plus className="h-4 w-4" />إضافة البنود</button>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">{dirty ? "توجد تعديلات غير محفوظة" : "كل التعديلات محفوظة"}</span>
          <button onClick={() => void save()} disabled={!dirty || saving} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-5 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}حفظ
          </button>
        </div>
      </div>
    </div>
  </>);
}
