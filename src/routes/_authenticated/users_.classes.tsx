import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Pencil, Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { IconClasses } from "@/components/sultan-icons";
import { classLabel, normSection, sectionIndex } from "@/lib/schedule-utils";

export const Route = createFileRoute("/_authenticated/users_/classes")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "الفصول | منصة السلطان المدرسية" },
      { name: "description", content: "إنشاء الفصول الدراسية وتعديلها وربطها بالعام الدراسي." },
      { property: "og:title", content: "الفصول | منصة السلطان المدرسية" },
      { property: "og:description", content: "إنشاء الفصول الدراسية وتعديلها وربطها بالعام الدراسي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ClassesPage,
});

const GRADES = [
  ...["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"].map((g) => `${g} ابتدائي`),
  ...["الأول", "الثاني", "الثالث"].map((g) => `${g} متوسط`),
  ...["الأول", "الثاني", "الثالث"].map((g) => `${g} ثانوي`),
];
const SECTIONS = Array.from({ length: 10 }, (_, i) => String(i + 1));
const DEFAULT_YEARS = ["1446هـ", "1447هـ", "1448هـ", "1449هـ"];
const YEARS_KEY = "sultan-custom-years";
const loadYears = () => {
  try {
    const v = JSON.parse(window.localStorage.getItem(YEARS_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x: unknown): x is string => typeof x === "string" && !!x) : [];
  } catch { return []; }
};
const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const inputCls = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

type Row = { id: string; academic_year: string; grade: string; section: string; name: string; capacity: number; homeroom_teacher_id: string | null };
type Form = Omit<Row, "id"> & { id?: string };

function ClassesPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; full_name: string }[]>([]);
  const [year, setYear] = useState("1448هـ");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [customYears, setCustomYears] = useState<string[]>(loadYears);
  const [addingYear, setAddingYear] = useState(false);
  const [newYear, setNewYear] = useState("");
  const [newYearInForm, setNewYearInForm] = useState(false);

  async function load() {
    const [{ data }, { data: t }] = await Promise.all([
      supabase.from("classes").select("*").order("grade").order("section"),
      supabase.from("teachers").select("id, full_name").order("full_name"),
    ]);
    setRows((data as Row[]) ?? []);
    setTeachers(t ?? []);
  }
  useEffect(() => { load(); }, []);

  const shown = rows
    .filter((r) => r.academic_year === year && (!q || r.grade.includes(q) || r.name.includes(q)))
    .sort((a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade) || sectionIndex(a.section) - sectionIndex(b.section));
  const tName = (id: string | null) => teachers.find((t) => t.id === id)?.full_name ?? "—";
  const years = Array.from(new Set<string>([...DEFAULT_YEARS, ...customYears, ...rows.map((r) => r.academic_year)]));

  function rememberYear(y: string) {
    const next = [...customYears, y];
    setCustomYears(next);
    try { window.localStorage.setItem(YEARS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }

  function addYear() {
    const y = newYear.trim();
    if (!y) return;
    if (years.includes(y)) return setMsg("هذا العام موجود بالفعل.");
    rememberYear(y);
    setYear(y);
    setNewYear("");
    setAddingYear(false);
    setMsg("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const y = form.academic_year.trim();
    if (!y) return setMsg("أدخل العام الدراسي أو اختر واحدًا من القائمة.");
    if (form.capacity < 1 || form.capacity > 60) return setMsg("السعة بين ١ و٦٠.");
    if (!years.includes(y)) rememberYear(y);
    setBusy(true); setMsg("");
    const { id, ...row } = form;
    row.academic_year = y;
    const res = id ? await supabase.from("classes").update(row).eq("id", id) : await supabase.from("classes").insert(row);
    setBusy(false);
    if (res.error) return setMsg(res.error.code === "23505" ? "هذا الفصل موجود مسبقًا في نفس العام الدراسي." : "تعذر الحفظ.");
    setForm(null); load();
  }

  async function remove(r: Row) {
    if (!confirm(`حذف فصل ${classLabel(r.grade, r.section)}؟`)) return;
    await supabase.from("classes").delete().eq("id", r.id);
    load();
  }

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link to="/users" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">إدارة المستخدمين <span className="mx-1">/</span> <span className="font-medium text-foreground">الفصول</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
        <div className="ds-rise mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="ds-glyph"><IconClasses className="h-6 w-6" /></div>
            <div>
              <h1 className="font-display text-3xl">الفصول</h1>
              <p className="mt-1 text-sm text-muted-foreground">فصول العام {year}: {ar(shown.length)}</p>
            </div>
          </div>
          <button onClick={() => { setMsg(""); setNewYearInForm(false); setForm({ academic_year: year, grade: GRADES[0]!, section: "1", name: "", capacity: 30, homeroom_teacher_id: null }); }} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground transition hover:-translate-y-0.5"><Plus className="h-4 w-4" />إنشاء فصل</button>
        </div>
        <div className="mb-4 grid gap-2 sm:grid-cols-[200px_1fr_auto]">
          <select value={year} onChange={(e) => setYear(e.target.value)} className={inputCls} aria-label="العام الدراسي">{years.map((y) => <option key={y} value={y}>العام الدراسي {y}</option>)}</select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالصف أو اسم الفصل" className={inputCls} aria-label="بحث" />
          {addingYear ? (
            <div className="flex items-center gap-2">
              <input value={newYear} onChange={(e) => setNewYear(e.target.value)} placeholder="مثال: 1450هـ" maxLength={20} className={inputCls + " w-44"} aria-label="عام دراسي جديد" />
              <button type="button" onClick={addYear} className="h-11 whitespace-nowrap rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground transition hover:-translate-y-0.5">إضافة</button>
              <button type="button" onClick={() => { setAddingYear(false); setNewYear(""); }} aria-label="إلغاء" className="grid h-11 w-11 place-items-center rounded-lg border border-border text-muted-foreground transition hover:text-foreground">✕</button>
            </div>
          ) : (
            <button type="button" onClick={() => { setMsg(""); setAddingYear(true); }} className="h-11 whitespace-nowrap rounded-lg border border-border bg-card px-4 text-sm font-bold text-primary transition hover:-translate-y-0.5 hover:border-gold">+ عام دراسي</button>
          )}
        </div>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>{["م", "الصف", "الفصل", "الاسم", "السعة", "رائد الفصل", ""].map((h, i) => <th key={i} className="p-3 text-right">{h}</th>)}</tr>
            </thead>
            <tbody>
              {!shown.length ? <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">لا توجد فصول في هذا العام بعد.</td></tr>
                : shown.map((r, i) => (
                  <tr key={r.id} className="border-t border-border hover:bg-muted/30">
                    <td className="p-3 font-bold text-gold">{ar(i + 1)}</td>
                    <td className="p-3 font-medium">{r.grade}</td>
                    <td className="p-3">فصل {normSection(r.section)}</td>
                    <td className="p-3">{r.name || "—"}</td>
                    <td className="p-3">{ar(r.capacity)}</td>
                    <td className="p-3">{tName(r.homeroom_teacher_id)}</td>
                    <td className="p-3"><div className="flex justify-end gap-1">
                      <Link to="/users/classes/$classId" params={{ classId: r.id }} className="inline-flex h-8 items-center rounded-md border border-border px-2 text-xs font-bold text-primary hover:border-gold">المواد المسندة</Link>
                      <button onClick={() => { setMsg(""); setNewYearInForm(false); setForm({ ...r }); }} aria-label="تعديل" className="grid h-8 w-8 place-items-center rounded-md border border-border text-primary hover:border-gold"><Pencil className="h-3.5 w-3.5" /></button>
                      <button onClick={() => remove(r)} aria-label="حذف" className="grid h-8 w-8 place-items-center rounded-md border border-border text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div></td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </main>

      {form && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm" onClick={() => setForm(null)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-xl">{form.id ? "تعديل الفصل" : "إنشاء فصل"}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="إغلاق" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <span className="mb-1.5 block text-xs font-bold text-primary">العام الدراسي</span>
                <select value={newYearInForm ? "__new" : form.academic_year} onChange={(e) => { if (e.target.value === "__new") { setNewYearInForm(true); setForm({ ...form, academic_year: "" }); } else { setNewYearInForm(false); setForm({ ...form, academic_year: e.target.value }); } }} className={inputCls}>
                  {years.map((y) => <option key={y}>{y}</option>)}
                  <option value="__new">＋ إضافة عام دراسي…</option>
                </select>
                {newYearInForm && <input value={form.academic_year} onChange={(e) => setForm({ ...form, academic_year: e.target.value })} placeholder="مثال: 1450هـ" maxLength={20} autoFocus className={inputCls + " mt-2"} aria-label="عام دراسي جديد" />}
              </label>
              <label><span className="mb-1.5 block text-xs font-bold text-primary">الصف</span><select value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })} className={inputCls}>{GRADES.map((g) => <option key={g}>{g}</option>)}</select></label>
              <label><span className="mb-1.5 block text-xs font-bold text-primary">الفصل</span><select value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} className={inputCls}>{SECTIONS.map((s) => <option key={s} value={s}>فصل {normSection(s)}</option>)}</select></label>
              <label><span className="mb-1.5 block text-xs font-bold text-primary">السعة</span><input type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className={inputCls} /></label>
              <label className="sm:col-span-2"><span className="mb-1.5 block text-xs font-bold text-primary">اسم الفصل (اختياري)</span><input value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></label>
              <label className="sm:col-span-2"><span className="mb-1.5 block text-xs font-bold text-primary">رائد الفصل</span><select value={form.homeroom_teacher_id ?? ""} onChange={(e) => setForm({ ...form, homeroom_teacher_id: e.target.value || null })} className={inputCls}><option value="">— بدون —</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></label>
            </div>
            {msg && <p className="mt-4 text-sm text-destructive">{msg}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="h-11 rounded-lg border border-border px-5 text-sm">إلغاء</button>
              <button disabled={busy} className="h-11 rounded-lg bg-primary px-6 text-sm font-bold text-primary-foreground disabled:opacity-60">{busy ? "جارٍ الحفظ…" : "حفظ"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
