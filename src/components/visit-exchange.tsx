import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Loader2, Pencil, Plus, Printer, Save, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { Button } from "@/components/ui/button";
import { ar } from "@/lib/schedule-utils";
import { compareGradeLabels } from "@/lib/grade-order";
import {
  VISIT_ITEMS, VISIT_RATINGS, VISIT_TARGET_PER_SEMESTER, emptyVisitItems, semesterFromDate, visitFollowup,
  type VisitExchange, type VisitItem, type VisitRating,
} from "@/lib/visit-exchange";

type Assignment = { subject: string; grade: string; section: string };
type Teacher = { id: string; full_name: string; specialization: string; teacher_assignments: Assignment[] };

type Form = {
  id?: string;
  visitor_teacher_id: string;
  visited_teacher_id: string;
  visit_date: string;
  subject: string;
  grade: string;
  section: string;
  period: string;
  lesson_topic: string;
  goal: string;
  items: VisitItem[];
  positives: string;
  recommendations: string;
  semester: number;
  academic_year: string;
};

const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = (visitor: string): Form => ({
  visitor_teacher_id: visitor, visited_teacher_id: "", visit_date: today(), subject: "", grade: "", section: "",
  period: "", lesson_topic: "", goal: "", items: emptyVisitItems(), positives: "", recommendations: "",
  semester: semesterFromDate(today()), academic_year: "1448هـ",
});

const hijri = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura");

function parseItems(raw: unknown): VisitItem[] {
  const base = emptyVisitItems();
  if (!Array.isArray(raw)) return base;
  return base.map((b, i) => {
    const o = raw[i] as Partial<VisitItem> | undefined;
    return { rating: o?.rating && (VISIT_RATINGS as readonly string[]).includes(o.rating) ? (o.rating as VisitRating) : null, note: typeof o?.note === "string" ? o.note : "" };
  });
}

export function VisitExchangePage({ mode }: { mode: "admin" | "self" }) {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [visits, setVisits] = useState<VisitExchange[]>([]);
  const [myIds, setMyIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [print, setPrint] = useState<VisitExchange | null>(null);
  const [fSem, setFSem] = useState<number>(semesterFromDate(today()));
  const [fYear, setFYear] = useState("1448هـ");

  async function load() {
    const [t, v, ids] = await Promise.all([
      supabase.rpc("visit_exchange_directory"),
      supabase.from("visit_exchanges").select("*").order("visit_date", { ascending: false }),
      supabase.rpc("my_teacher_ids"),
    ]);
    setTeachers((t.data ?? []) as unknown as Teacher[]);
    setVisits(((v.data ?? []) as unknown as (Omit<VisitExchange, "items"> & { items: unknown })[]).map((x) => ({ ...x, items: parseItems(x.items) })));
    setMyIds((ids.data as string[] | null) ?? []);
    setLoading(false);
  }
  useEffect(() => { void load(); }, []);

  const nameOf = useMemo(() => {
    const m = new Map(teachers.map((t) => [t.id, t.full_name]));
    return (id: string) => m.get(id) ?? "—";
  }, [teachers]);

  const myVisits = useMemo(() => mode === "admin" ? visits : visits.filter((v) => myIds.includes(v.visitor_teacher_id)), [visits, myIds, mode]);
  const hostedVisits = useMemo(() => mode === "self" ? visits.filter((v) => myIds.includes(v.visited_teacher_id) && !myIds.includes(v.visitor_teacher_id)) : [], [visits, myIds, mode]);
  const followup = useMemo(() => visitFollowup(teachers, visits, fSem, fYear), [teachers, visits, fSem, fYear]);

  function startNew() {
    const visitor = mode === "self" ? (myIds[0] ?? "") : "";
    if (mode === "self" && !visitor) { toast.error("لم يُربط حسابك بسجل معلم بعد"); return; }
    setForm(emptyForm(visitor));
  }
  function startEdit(v: VisitExchange) {
    setForm({
      id: v.id, visitor_teacher_id: v.visitor_teacher_id, visited_teacher_id: v.visited_teacher_id, visit_date: v.visit_date,
      subject: v.subject, grade: v.grade, section: v.section, period: v.period ? String(v.period) : "", lesson_topic: v.lesson_topic,
      goal: v.goal, items: v.items.map((i) => ({ ...i })), positives: v.positives, recommendations: v.recommendations,
      semester: v.semester, academic_year: v.academic_year,
    });
  }
  function pickVisited(id: string) {
    if (!form) return;
    const t = teachers.find((x) => x.id === id);
    const a = t?.teacher_assignments?.[0];
    setForm({ ...form, visited_teacher_id: id, subject: a?.subject ?? form.subject, grade: a?.grade ?? form.grade, section: a?.section ?? form.section });
  }

  async function save() {
    if (!form) return;
    if (!form.visitor_teacher_id || !form.visited_teacher_id) { toast.error("اختر المعلم الزائر والمعلم المزار"); return; }
    if (form.visitor_teacher_id === form.visited_teacher_id) { toast.error("المعلم الزائر والمزار لا يمكن أن يكونا نفس الشخص"); return; }
    if (!form.visit_date) { toast.error("حدد تاريخ الزيارة"); return; }
    setBusy(true);
    const row = {
      visitor_teacher_id: form.visitor_teacher_id, visited_teacher_id: form.visited_teacher_id, visit_date: form.visit_date,
      subject: form.subject, grade: form.grade, section: form.section, period: form.period ? Number(form.period) : null,
      lesson_topic: form.lesson_topic, goal: form.goal, items: form.items as never, positives: form.positives,
      recommendations: form.recommendations, semester: form.semester, academic_year: form.academic_year,
    };
    const { error } = form.id
      ? await supabase.from("visit_exchanges").update(row).eq("id", form.id)
      : await supabase.from("visit_exchanges").insert(row);
    setBusy(false);
    if (error) { toast.error("تعذّر حفظ الزيارة"); return; }
    toast.success("حُفظت الزيارة");
    setForm(null);
    void load();
  }

  async function remove(v: VisitExchange) {
    if (!confirm(`حذف زيارة ${nameOf(v.visitor_teacher_id)} إلى ${nameOf(v.visited_teacher_id)} نهائيًا؟`)) return;
    const { error } = await supabase.from("visit_exchanges").delete().eq("id", v.id);
    if (error) { toast.error("تعذّر حذف الزيارة"); return; }
    toast.success("حُذفت الزيارة");
    void load();
  }

  const input = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
  const label = "mb-1 block text-xs font-medium text-muted-foreground";

  /* ---------- معاينة الطباعة ---------- */
  if (print) {
    const v = print;
    return (
      <div className="min-h-screen bg-background" dir="rtl">
        <style>{`
          .vx-report{width:194mm;min-height:277mm;margin-inline:auto}
          .vx-report table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11px;line-height:1.65}
          .vx-report th,.vx-report td{border:1px solid var(--royal-500);padding:6px 5px;vertical-align:top;white-space:normal;overflow-wrap:break-word}
          .vx-report th{background:var(--royal-100);font-weight:800;text-align:center;vertical-align:middle}
          .vx-meta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--royal-500);margin-bottom:10px}
          .vx-meta>div{padding:6px 8px;text-align:center;border-left:1px solid var(--royal-500)}
          .vx-meta>div:last-child{border-left:0}
          .vx-meta b{display:block;font-size:13px;color:var(--royal-700)}
          .vx-meta span{font-size:10px;color:var(--royal-700)}
          .vx-section{margin-top:10px;break-inside:avoid}
          .vx-section-title{margin:0 0 5px;padding:5px 9px;border-right:4px solid var(--accent-gold);background:var(--royal-100);font-size:12px;font-weight:800}
          .vx-box{border:1px solid var(--royal-500);border-radius:4px;padding:8px 10px;min-height:44px;line-height:1.8;font-size:11px}
          .vx-signs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:14px;text-align:center;font-size:11px}
          .vx-signs b{display:block;margin-bottom:18px;color:var(--royal-700)}
          @media print{@page{size:A4 portrait;margin:8mm}
            body{color:var(--print-ink)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
            html,body,.min-h-screen{background:var(--print-paper)!important}
            .no-print{display:none!important} main{padding:0!important;max-width:none!important}
            .vx-report{width:auto!important;min-height:0!important;border:none!important;box-shadow:none!important;padding:0!important}
            .vx-report table{font-size:9px!important;line-height:1.45!important}
            .vx-report th,.vx-report td{padding:1.3mm 1mm!important}
            .vx-report tr,.vx-section,.vx-signs{break-inside:avoid!important}}
        `}</style>
        <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5">
            <button onClick={() => setPrint(null)} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary" aria-label="إغلاق"><X className="h-5 w-5" /></button>
            <span className="text-sm font-medium">معاينة قبل الطباعة</span>
            <Button onClick={() => printPage()} className="ms-auto"><Printer className="h-4 w-4" /> طباعة</Button>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-5 py-8">
          <section className="vx-report rounded-2xl border border-border bg-card p-6 text-foreground shadow-sm">
            <div className="mb-4"><PrintHeader title="استمارة تبادل الزيارات الصفية" /></div>
            <div className="vx-meta">
              <div><b>{nameOf(v.visitor_teacher_id)}</b><span>المعلم الزائر</span></div>
              <div><b>{nameOf(v.visited_teacher_id)}</b><span>المعلم المزار</span></div>
              <div><b>{hijri(v.visit_date)}</b><span>التاريخ</span></div>
              <div><b>{v.subject || "—"}</b><span>المادة</span></div>
              <div><b>{v.grade || "—"}</b><span>الصف</span></div>
              <div><b>{v.section || "—"}</b><span>الفصل</span></div>
              <div><b>{v.period ? ar(v.period) : "—"}</b><span>الحصة</span></div>
              <div><b>{v.lesson_topic || "—"}</b><span>موضوع الدرس</span></div>
            </div>
            <div className="vx-section">
              <h2 className="vx-section-title">الهدف من الزيارة</h2>
              <div className="vx-box">{v.goal || "—"}</div>
            </div>
            <div className="vx-section">
              <h2 className="vx-section-title">عناصر التقييم</h2>
              <table>
                <thead><tr><th style={{ width: "5%" }}>م</th><th>المجال</th>{VISIT_RATINGS.map((r) => <th key={r} style={{ width: "9%" }}>{r}</th>)}<th style={{ width: "22%" }}>ملحوظات</th></tr></thead>
                <tbody>
                  {VISIT_ITEMS.map((item, i) => (
                    <tr key={i}>
                      <td className="text-center font-bold">{ar(i + 1)}</td>
                      <td>{item}</td>
                      {VISIT_RATINGS.map((r) => <td key={r} className="text-center font-bold">{v.items[i]?.rating === r ? "✓" : ""}</td>)}
                      <td>{v.items[i]?.note || ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="vx-section">
              <h2 className="vx-section-title">الملاحظات الإيجابية للمعلم الزائر</h2>
              <div className="vx-box">{v.positives || "—"}</div>
            </div>
            <div className="vx-section">
              <h2 className="vx-section-title">التوصيات التي يوصي بها المعلم الزائر</h2>
              <div className="vx-box">{v.recommendations || "—"}</div>
            </div>
            <div className="vx-signs">
              <div><b>المعلم الزائر</b>{nameOf(v.visitor_teacher_id)}<div className="mt-6">التوقيع: ....................</div></div>
              <div><b>المعلم المزار</b>{nameOf(v.visited_teacher_id)}<div className="mt-6">التوقيع: ....................</div></div>
              <div><b>مدير المدرسة</b><div className="mt-10">التوقيع: ....................</div></div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  /* ---------- نموذج التسجيل ---------- */
  if (form) {
    const visited = teachers.find((t) => t.id === form.visited_teacher_id);
    const assignments = visited?.teacher_assignments ?? [];
    return (
      <div className="space-y-4" dir="rtl">
        <div className="ds-card flex flex-wrap items-center gap-3 p-4">
          <button onClick={() => setForm(null)} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button>
          <b>{form.id ? "تعديل زيارة" : "تسجيل زيارة جديدة"}</b>
          <Button onClick={save} disabled={busy} className="ms-auto">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ الزيارة</Button>
        </div>

        <section className="ds-card space-y-3 p-5">
          <h3 className="font-display text-lg">البيانات الأساسية</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {mode === "admin" && (
              <div>
                <label className={label} htmlFor="vx-visitor">المعلم الزائر</label>
                <select id="vx-visitor" value={form.visitor_teacher_id} onChange={(e) => setForm({ ...form, visitor_teacher_id: e.target.value })} className={input}>
                  <option value="">اختر</option>
                  {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className={label} htmlFor="vx-visited">المعلم المزار</label>
              <select id="vx-visited" value={form.visited_teacher_id} onChange={(e) => pickVisited(e.target.value)} className={input}>
                <option value="">اختر</option>
                {teachers.filter((t) => t.id !== form.visitor_teacher_id).map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="vx-date">التاريخ</label>
              <input id="vx-date" type="date" value={form.visit_date} onChange={(e) => setForm({ ...form, visit_date: e.target.value, semester: semesterFromDate(e.target.value) })} className={input} />
            </div>
            <div>
              <label className={label} htmlFor="vx-sem">الفصل الدراسي</label>
              <select id="vx-sem" value={form.semester} onChange={(e) => setForm({ ...form, semester: Number(e.target.value) })} className={input}>
                <option value={1}>الفصل الأول</option>
                <option value={2}>الفصل الثاني</option>
              </select>
            </div>
            <div>
              <label className={label} htmlFor="vx-subject">المادة</label>
              <input id="vx-subject" list="vx-subjects" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={input} />
              <datalist id="vx-subjects">{[...new Set(assignments.map((a) => a.subject).filter(Boolean))].map((s) => <option key={s} value={s} />)}</datalist>
            </div>
            <div>
              <label className={label} htmlFor="vx-grade">الصف</label>
              <input id="vx-grade" list="vx-grades" value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })} className={input} />
              <datalist id="vx-grades">{[...new Set(assignments.map((a) => a.grade).filter(Boolean))].sort(compareGradeLabels).map((s) => <option key={s} value={s} />)}</datalist>
            </div>
            <div>
              <label className={label} htmlFor="vx-section">الفصل</label>
              <input id="vx-section" list="vx-sections" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} className={input} />
              <datalist id="vx-sections">{[...new Set(assignments.map((a) => a.section).filter(Boolean))].sort(compareGradeLabels).map((s) => <option key={s} value={s} />)}</datalist>
            </div>
            <div>
              <label className={label} htmlFor="vx-period">الحصة</label>
              <select id="vx-period" value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} className={input}>
                <option value="">—</option>
                {[1, 2, 3, 4, 5, 6, 7].map((p) => <option key={p} value={p}>{ar(p)}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={label} htmlFor="vx-topic">موضوع الدرس</label>
              <input id="vx-topic" value={form.lesson_topic} onChange={(e) => setForm({ ...form, lesson_topic: e.target.value })} className={input} />
            </div>
            <div className="sm:col-span-2">
              <label className={label} htmlFor="vx-goal">الهدف من الزيارة</label>
              <input id="vx-goal" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} className={input} />
            </div>
          </div>
        </section>

        <section className="ds-card space-y-3 p-5">
          <h3 className="font-display text-lg">عناصر التقييم</h3>
          <div className="space-y-2">
            {VISIT_ITEMS.map((item, i) => (
              <div key={i} className="rounded-lg border border-border p-3">
                <div className="mb-2 text-sm font-medium"><span className="me-1 font-bold text-primary">{ar(i + 1)}.</span>{item}</div>
                <div className="flex flex-wrap items-center gap-2">
                  {VISIT_RATINGS.map((r) => (
                    <button key={r} type="button" onClick={() => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, rating: x.rating === r ? null : r } : x)) })}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${form.items[i]?.rating === r ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-primary"}`}>
                      {r}
                    </button>
                  ))}
                  <input value={form.items[i]?.note ?? ""} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)) })} placeholder="ملحوظات" className={`${input} min-w-[180px] flex-1`} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="ds-card space-y-3 p-5">
          <div>
            <label className={label} htmlFor="vx-pos">الملاحظات الإيجابية للمعلم الزائر</label>
            <textarea id="vx-pos" rows={3} value={form.positives} onChange={(e) => setForm({ ...form, positives: e.target.value })} className={input} />
          </div>
          <div>
            <label className={label} htmlFor="vx-rec">التوصيات التي يوصي بها المعلم الزائر</label>
            <textarea id="vx-rec" rows={3} value={form.recommendations} onChange={(e) => setForm({ ...form, recommendations: e.target.value })} className={input} />
          </div>
        </section>
      </div>
    );
  }

  /* ---------- القوائم والمتابعة ---------- */
  if (loading) return <p className="text-sm text-muted-foreground">جارٍ التحميل…</p>;

  const visitCard = (v: VisitExchange, mine: boolean) => (
    <article key={v.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Users className="h-4 w-4 text-primary" />
        <b className="text-sm">{nameOf(v.visitor_teacher_id)}</b>
        <span className="text-xs text-muted-foreground">زار</span>
        <b className="text-sm">{nameOf(v.visited_teacher_id)}</b>
        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{hijri(v.visit_date)}</span>
        {v.subject && <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{v.subject}</span>}
        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{v.semester === 2 ? "الفصل الثاني" : "الفصل الأول"}</span>
        <div className="ms-auto flex gap-1">
          <Button variant="outline" size="icon" onClick={() => setPrint(v)} aria-label="طباعة الاستمارة" title="طباعة الاستمارة"><Printer className="h-4 w-4" /></Button>
          {mine && <Button variant="outline" size="icon" onClick={() => startEdit(v)} aria-label="تعديل الزيارة" title="تعديل"><Pencil className="h-4 w-4" /></Button>}
          {mine && <Button variant="outline" size="icon" onClick={() => void remove(v)} className="text-destructive hover:bg-destructive/10" aria-label="حذف الزيارة" title="حذف"><Trash2 className="h-4 w-4" /></Button>}
        </div>
      </div>
      {(v.lesson_topic || v.goal) && <p className="mt-2 text-xs text-muted-foreground">{[v.lesson_topic && `الدرس: ${v.lesson_topic}`, v.goal && `الهدف: ${v.goal}`].filter(Boolean).join(" · ")}</p>}
    </article>
  );

  return (
    <div className="space-y-4" dir="rtl">
      <div className="ds-card flex flex-wrap items-center gap-3 p-4">
        <div><b>تبادل الزيارات الصفية</b><p className="text-xs text-muted-foreground">يسجّل المعلم الزائر الاستمارة، ويطّلع عليها المعلم المزار ومدير المدرسة، وتُطبع للتوقيع.</p></div>
        <Button onClick={startNew} className="ms-auto"><Plus className="h-4 w-4" /> تسجيل زيارة</Button>
      </div>

      {mode === "admin" && (
        <section className="ds-card p-5">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h3 className="font-display text-lg">متابعة الزيارات — الحد الأدنى {ar(VISIT_TARGET_PER_SEMESTER)} زيارتان بالفصل</h3>
            <select value={fSem} onChange={(e) => setFSem(Number(e.target.value))} className={`${input} w-auto`} aria-label="الفصل الدراسي">
              <option value={1}>الفصل الأول</option>
              <option value={2}>الفصل الثاني</option>
            </select>
            <input value={fYear} onChange={(e) => setFYear(e.target.value)} className={`${input} w-24`} aria-label="العام الدراسي" />
          </div>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[420px] text-sm">
              <thead><tr className="bg-muted/50 text-xs text-muted-foreground"><th className="p-2 text-right">المعلم</th><th className="p-2">زياراته كزائر</th><th className="p-2">الحالة</th></tr></thead>
              <tbody>
                {followup.map((r) => (
                  <tr key={r.teacher_id} className="border-t border-border">
                    <td className="p-2 font-medium">{r.full_name}</td>
                    <td className="p-2 text-center">{ar(r.count)}</td>
                    <td className="p-2 text-center">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${r.done ? "bg-status/15 text-status" : "bg-destructive/10 text-destructive"}`}>{r.done ? "أنجز" : `متبقٍ ${ar(VISIT_TARGET_PER_SEMESTER - r.count)}`}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h3 className="font-display text-lg">{mode === "admin" ? "جميع الزيارات المسجلة" : "زياراتي"}</h3>
        {!myVisits.length ? <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">لا توجد زيارات مسجلة بعد.</div> : myVisits.map((v) => visitCard(v, mode === "admin" || myIds.includes(v.visitor_teacher_id)))}
      </section>

      {hostedVisits.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display text-lg">زيارات استُضفت فيها</h3>
          {hostedVisits.map((v) => visitCard(v, false))}
        </section>
      )}
    </div>
  );
}
