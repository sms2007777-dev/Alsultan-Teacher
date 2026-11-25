import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Printer, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getPdAnnualOverview } from "@/lib/pd-annual.functions";
import { ar } from "@/lib/schedule-utils";
import { printPage } from "@/lib/print";
import { PrintHeader } from "@/components/print-header";
import { PersonIdentity } from "@/components/record-presentation";

type St = "attended" | "absent" | "exempt";
const LBL: Record<St, string> = { attended: "تم الحضور", absent: "لم يتم الحضور", exempt: "غير ملزمة" };
const CLS: Record<St, string> = {
  attended: "bg-info text-on-brand",
  absent: "bg-destructive text-destructive-foreground",
  exempt: "bg-muted-foreground text-background",
};
type Course = { id: string; name: string; circular_date: string | null; provider: string; attendance: Record<string, St> };
type Person = { id: string; full_name: string; role: string };

/** الدورات الإلزامية: اسم الدورة وتاريخ التعميم والجهة، ثم رصد الحضور لكل المعلمين والإداريين. */
export function MandatoryCourses() {
  const fetchOverview = useServerFn(getPdAnnualOverview);
  const [people, setPeople] = useState<Person[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", circular_date: "", provider: "" });
  const [att, setAtt] = useState<Record<string, St>>({});
  const [saving, setSaving] = useState(false);

  async function loadCourses() {
    const { data } = await supabase.from("mandatory_courses").select("*").order("created_at", { ascending: false });
    setCourses((data ?? []) as unknown as Course[]);
  }
  useEffect(() => {
    void loadCourses();
    void fetchOverview().then((o) => {
      const t = (o.teachers as any[]).map((x) => ({ id: x.id, full_name: x.full_name, role: "معلم", nid: x.national_id }));
      const ids = new Set(t.map((x) => x.nid)); const nm = new Set(t.map((x) => x.full_name.trim()));
      const s = (o.staff as any[]).filter((x) => !ids.has(x.national_id) && !nm.has(x.full_name.trim()))
        .map((x) => ({ id: x.id, full_name: x.full_name, role: x.position || "إداري" }));
      setPeople([...t, ...s].sort((a, b) => a.full_name.localeCompare(b.full_name, "ar")));
    }).catch(() => toast.error("تعذر تحميل الأسماء"));
  }, []);

  const cur = courses.find((c) => c.id === sel) ?? null;
  useEffect(() => { setAtt(cur?.attendance ?? {}); }, [sel, courses]);

  async function addCourse() {
    if (!form.name.trim()) { toast.error("اكتب اسم الدورة"); return; }
    const { data, error } = await supabase.from("mandatory_courses").insert({ name: form.name.trim(), circular_date: form.circular_date || null, provider: form.provider.trim() }).select("id").single();
    if (error) { toast.error("تعذر الإضافة"); return; }
    setForm({ name: "", circular_date: "", provider: "" });
    await loadCourses(); setSel(data.id); toast.success("أُضيفت الدورة");
  }
  async function save() {
    if (!cur) return;
    setSaving(true);
    const { error } = await supabase.from("mandatory_courses").update({ attendance: att, updated_at: new Date().toISOString() }).eq("id", cur.id);
    setSaving(false);
    if (error) { toast.error("تعذر الحفظ"); return; }
    toast.success("تم الحفظ"); void loadCourses();
  }
  async function remove(id: string) {
    if (!confirm("حذف الدورة؟")) return;
    await supabase.from("mandatory_courses").delete().eq("id", id);
    if (sel === id) setSel(null);
    void loadCourses();
  }
  const setAll = (s: St | null) => setAtt(s ? Object.fromEntries(people.map((p) => [p.id, s])) : {});
  const counts = useMemo(() => {
    const c = { attended: 0, absent: 0, exempt: 0, none: 0 };
    people.forEach((p) => { const v = att[p.id]; if (v) c[v]++; else c.none++; });
    return c;
  }, [att, people]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-4 print:hidden">
        <div className="mb-3 font-display text-lg font-bold">إضافة دورة إلزامية</div>
        <div className="grid gap-2 sm:grid-cols-4">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="اسم الدورة" className="rounded-lg border border-border bg-background px-3 py-2 text-sm sm:col-span-2" />
          <label className="text-xs text-muted-foreground">تاريخ التعميم<input type="date" value={form.circular_date} onChange={(e) => setForm({ ...form, circular_date: e.target.value })} className="mt-0.5 w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground" /></label>
          <input value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} placeholder="الجهة" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        </div>
        <button onClick={() => void addCourse()} className="mt-3 inline-flex items-center gap-1 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"><Plus className="h-4 w-4" />إضافة</button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 print:hidden">
        {courses.map((c) => (
          <div key={c.id} onClick={() => setSel(c.id)} className={`cursor-pointer rounded-xl border p-3 ${sel === c.id ? "border-primary ring-2 ring-primary/30" : "border-border"} bg-card`}>
            <div className="flex items-start justify-between gap-2"><b>{c.name}</b>
              <button onClick={(e) => { e.stopPropagation(); void remove(c.id); }} className="text-destructive"><Trash2 className="h-4 w-4" /></button></div>
            <div className="mt-1 text-xs text-muted-foreground">التعميم: {c.circular_date || "—"} · الجهة: {c.provider || "—"}</div>
          </div>
        ))}
        {!courses.length && <p className="text-sm text-muted-foreground">لا توجد دورات بعد.</p>}
      </div>

      {cur && (
        <div className="mc-print space-y-3 rounded-2xl border border-border bg-card p-4">
          <div className="hidden print:block"><PrintHeader /></div>
          <div className="text-center">
            <div className="font-display text-lg font-bold">{cur.name}</div>
            <div className="text-xs text-muted-foreground">تاريخ التعميم: {cur.circular_date || "—"} · الجهة: {cur.provider || "—"}</div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-info px-2 py-1 text-info">حضر: {ar(counts.attended)}</span>
            <span className="rounded-full bg-destructive/10 px-2 py-1 text-destructive">لم يحضر: {ar(counts.absent)}</span>
            <span className="rounded-full bg-muted px-2 py-1">غير ملزمة: {ar(counts.exempt)}</span>
            <span className="rounded-full bg-muted px-2 py-1">غير مرصود: {ar(counts.none)}</span>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <span className="self-center text-xs text-muted-foreground">للكل:</span>
            {(Object.keys(LBL) as St[]).map((s) => <button key={s} onClick={() => setAll(s)} className={`rounded-lg px-3 py-1.5 text-xs ${CLS[s]}`}>{LBL[s]}</button>)}
            <button onClick={() => setAll(null)} className="rounded-lg border border-border px-3 py-1.5 text-xs">مسح</button>
            <div className="flex-1" />
            <button onClick={() => void save()} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground"><Save className="h-3.5 w-3.5" />حفظ</button>
            <button onClick={() => printPage()} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs"><Printer className="h-3.5 w-3.5" />طباعة</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-right"><th className="p-2 w-10">م</th><th className="p-2">الاسم</th><th className="p-2">الصفة</th><th className="p-2">الحالة</th></tr></thead>
              <tbody>{people.map((p, i) => (
                <tr key={p.id} className="border-b border-border/60">
                  <td className="p-2">{ar(i + 1)}</td><td className="p-2"><span className="print:hidden"><PersonIdentity name={p.full_name} /></span><span className="hidden print:inline">{p.full_name}</span></td><td className="p-2 text-xs text-muted-foreground">{p.role}</td>
                  <td className="p-2">
                    <div className="flex flex-wrap gap-1 print:hidden">
                      {(Object.keys(LBL) as St[]).map((s) => <button key={s} onClick={() => setAtt({ ...att, [p.id]: s })} className={`rounded-md px-2 py-1 text-xs ${att[p.id] === s ? CLS[s] : "border border-border text-muted-foreground"}`}>{LBL[s]}</button>)}
                    </div>
                    <span className="hidden print:inline">{att[p.id] ? LBL[att[p.id] as St] : "—"}</span>
                  </td>
                </tr>))}</tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
