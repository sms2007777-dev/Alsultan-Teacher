import { normName } from "@/lib/schedule-utils";
import { printPage } from "@/lib/print";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Crown, Plus, Printer, RotateCcw, Trash2, Users, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { ar } from "@/lib/schedule-utils";
import { PersonIdentity } from "@/components/record-presentation";
import { PlcReports } from "@/components/plc-report";

type Teacher = { id: string; full_name: string; staff?: boolean };
type Meeting = { id: string; title: string; meeting_date: string | null; day_name: string; leader_id: string | null; member_ids: string[]; status: string; completed_at: string | null };
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const dayOf = (d: string | null) => (d ? DAYS[new Date(d + "T00:00:00").getDay()] ?? "" : "");
const hijri = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }) : "");
const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const GROUP = 4;

export function Plc() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [staff, setStaff] = useState<Teacher[]>([]);
  const [rows, setRows] = useState<Meeting[]>([]);
  const [view, setView] = useState<"plan" | "stats" | "reports">("plan");
  const [gen, setGen] = useState({ open: false, title: "مجتمع التعلم المهني", from: iso(new Date()), perDay: 1, days: [0, 1, 2, 3, 4] });
  const [edit, setEdit] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [openT, setOpenT] = useState<string | null>(null);

  const load = async () => {
    const [t, m, st] = await Promise.all([
      supabase.from("teachers").select("id, full_name").order("full_name"),
      supabase.from("plc_meetings").select("*").order("meeting_date", { ascending: true, nullsFirst: false }),
      supabase.from("staff").select("id, full_name").eq("is_active", true).order("full_name"),
    ]);
    const tn = new Set((t.data ?? []).map((x) => normName(x.full_name)));
    setStaff((st.data ?? []).filter((x) => !tn.has(normName(x.full_name))).map((x) => ({ ...x, staff: true })));
    setTeachers(t.data ?? []); setRows((m.data as Meeting[]) ?? []);
  };
  useEffect(() => { load(); }, []);
  const people = useMemo(() => [...teachers, ...staff], [teachers, staff]);
  const name = (id: string | null) => people.find((t) => t.id === id)?.full_name ?? "—";
  const label = (t: Teacher) => (t.staff ? `${t.full_name} — هيئة إدارية` : t.full_name);

  const generate = async () => {
    if (!teachers.length) { toast.error("لا يوجد معلمون"); return; }
    if (rows.some((r) => r.status !== "done") && !confirm("سيتم استبدال الاجتماعات غير المنجزة بخطة جديدة. متابعة؟")) return;
    const sorted = [...teachers].sort((a, b) => a.full_name.localeCompare(b.full_name, "ar"));
    const groups: string[][] = [];
    for (let i = 0; i < sorted.length; i += GROUP) groups.push(sorted.slice(i, i + GROUP).map((t) => t.id));
    const last = groups[groups.length - 1], prev = groups[groups.length - 2];
    if (prev && last && last.length === 1) { prev.push(...last); groups.pop(); }
    const d = new Date(gen.from + "T00:00:00"); const dates: string[] = [];
    while (dates.length < groups.length) {
      if (gen.days.includes(d.getDay())) for (let k = 0; k < gen.perDay && dates.length < groups.length; k++) dates.push(iso(d));
      d.setDate(d.getDate() + 1);
      if (!gen.days.length) break;
    }
    await supabase.from("plc_meetings").delete().neq("status", "done");
    const { error } = await supabase.from("plc_meetings").insert(groups.map((g, i) => ({
      title: `${gen.title} ${ar(i + 1)}`, meeting_date: dates[i] ?? null, day_name: dayOf(dates[i] ?? null), leader_id: g[0] ?? null, member_ids: g,
    })));
    if (error) { toast.error("تعذّر التوليد"); return; }
    toast.success(`تم توليد ${ar(groups.length)} مجتمعًا مهنيًا`); setGen({ ...gen, open: false }); load();
  };

  const patch = async (id: string, p: Partial<Meeting>) => {
    if ("meeting_date" in p) p.day_name = dayOf(p.meeting_date ?? null);
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
    const { error } = await supabase.from("plc_meetings").update(p).eq("id", id);
    if (error) toast.error("تعذّر الحفظ");
  };
  const addOne = async () => {
    const { error } = await supabase.from("plc_meetings").insert({ title: "مجتمع تعلم مهني", member_ids: [] });
    if (!error) load();
  };
  const remove = async (id: string) => { if (!confirm("حذف الاجتماع؟")) return; await supabase.from("plc_meetings").delete().eq("id", id); load(); };

  const stats = useMemo(() => people.map((t) => {
    const all = rows.filter((r) => r.member_ids.includes(t.id) || r.leader_id === t.id);
    const done = all.filter((r) => r.status === "done");
    return { t, total: all.length, done, led: done.filter((r) => r.leader_id === t.id).length };
  }).sort((a, b) => b.done.length - a.done.length || a.t.full_name.localeCompare(b.t.full_name, "ar")), [people, rows]);
  const doneCount = rows.filter((r) => r.status === "done").length;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {[["عدد المجتمعات", rows.length], ["المنجزة", doneCount], ["قيد التنفيذ", rows.length - doneCount]].map(([l, v]) => (
          <div key={l as string} className="rounded-2xl border border-border bg-card p-4"><div className="text-xs text-muted-foreground">{l}</div><div className="font-display text-3xl text-primary">{ar(v as number)}</div></div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-xl border border-border bg-card p-1">
          {([["plan", "خطة المجتمعات"], ["stats", "مشاركات المعلمين"], ["reports", "نموذج تقرير الجلسة"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setView(k)} className={`rounded-lg px-4 py-2 text-sm ${view === k ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{l}</button>
          ))}
        </div>
        <div className="ms-auto flex flex-wrap gap-2">
          <button onClick={() => setGen({ ...gen, open: !gen.open })} className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-accent-foreground"><Wand2 className="h-4 w-4" /> توليد الخطة تلقائيًا</button>
          <button onClick={addOne} className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm"><Plus className="h-4 w-4" /> مجتمع يدوي</button>
          <button onClick={() => setPrinting(true)} className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm"><Printer className="h-4 w-4" /> طباعة الخطة</button>
        </div>
      </div>

      {gen.open && (
        <div className="grid gap-4 rounded-2xl border border-accent/40 bg-card p-5">
          <p className="text-sm text-muted-foreground">يوزّع المعلمين ({ar(teachers.length)}) تلقائيًا كل {ar(GROUP)} في مجتمع واحد، ويكون أول عضو قائدًا (قابل للتعديل).</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-sm">عنوان المجتمع<input value={gen.title} onChange={(e) => setGen({ ...gen, title: e.target.value })} className="rounded-lg border border-input bg-background px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">تاريخ البداية<input type="date" value={gen.from} onChange={(e) => setGen({ ...gen, from: e.target.value })} className="rounded-lg border border-input bg-background px-3 py-2" /><span className="text-xs text-accent">{hijri(gen.from)}</span></label>
            <label className="grid gap-1 text-sm">مجتمعات في اليوم<select value={gen.perDay} onChange={(e) => setGen({ ...gen, perDay: +e.target.value })} className="rounded-lg border border-input bg-background px-3 py-2">{[1, 2, 3].map((n) => <option key={n} value={n}>{ar(n)}</option>)}</select></label>
          </div>
          <div className="flex flex-wrap gap-2">{DAYS.map((d, i) => (
            <button key={d} onClick={() => setGen({ ...gen, days: gen.days.includes(i) ? gen.days.filter((x) => x !== i) : [...gen.days, i] })} className={`rounded-full border px-3 py-1 text-sm ${gen.days.includes(i) ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{d}</button>
          ))}</div>
          <button onClick={generate} className="justify-self-start rounded-xl bg-primary px-5 py-2 text-sm text-primary-foreground">توليد الآن</button>
        </div>
      )}

      {view === "plan" && (
        <div className="grid gap-4 md:grid-cols-2">
          {!rows.length && <p className="rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground md:col-span-2">لا توجد مجتمعات بعد — اضغط «توليد الخطة تلقائيًا».</p>}
          {rows.map((m) => {
            const done = m.status === "done"; const editing = edit === m.id && !done;
            return (
              <article key={m.id} className={`grid gap-3 rounded-2xl border bg-card p-4 transition-shadow hover:shadow-md ${done ? "border-primary/50" : "border-border"}`}>
                <div className="flex items-start gap-2">
                  {editing ? <input value={m.title} onChange={(e) => patch(m.id, { title: e.target.value })} className="flex-1 rounded-lg border border-input bg-background px-2 py-1 font-semibold" />
                    : <h3 className="flex-1 font-semibold">{m.title}</h3>}
                  <span className={`rounded-full px-2 py-0.5 text-xs ${done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{done ? "تم الإنجاز" : "مخطط"}</span>
                </div>
                {editing ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="grid gap-1 text-xs">التاريخ<input type="date" value={m.meeting_date ?? ""} onChange={(e) => patch(m.id, { meeting_date: e.target.value || null })} className="rounded-lg border border-input bg-background px-2 py-1.5 text-sm" /></label>
                    <label className="grid gap-1 text-xs">قائد المجتمع<select value={m.leader_id ?? ""} onChange={(e) => patch(m.id, { leader_id: e.target.value || null })} className="rounded-lg border border-input bg-background px-2 py-1.5 text-sm"><option value="">—</option>{people.map((t) => <option key={t.id} value={t.id}>{label(t)}</option>)}</select></label>
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">{m.meeting_date ? <>{m.day_name} — {hijri(m.meeting_date)} <span className="text-xs">({m.meeting_date})</span></> : "بدون تاريخ"}</div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {m.member_ids.map((id) => (
                    <span key={id} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${id === m.leader_id ? "bg-accent/20 text-foreground" : "bg-secondary"}`}>
                      {id === m.leader_id && <Crown className="h-3 w-3 text-accent" />}{name(id)}
                      {editing && <button onClick={() => patch(m.id, { member_ids: m.member_ids.filter((x) => x !== id) })}><X className="h-3 w-3" /></button>}
                    </span>
                  ))}
                  {m.leader_id && !m.member_ids.includes(m.leader_id) && <span className="inline-flex items-center gap-1 rounded-full bg-accent/20 px-2.5 py-1 text-xs"><Crown className="h-3 w-3 text-accent" />{name(m.leader_id)}</span>}
                </div>
                {editing && (
                  <select value="" onChange={(e) => e.target.value && patch(m.id, { member_ids: [...m.member_ids, e.target.value] })} className="rounded-lg border border-input bg-background px-2 py-1.5 text-sm">
                    <option value="">+ إضافة عضو (يُسمح بالتكرار في مجتمعات أخرى)</option>
                    {people.filter((t) => !m.member_ids.includes(t.id)).map((t) => <option key={t.id} value={t.id}>{label(t)}</option>)}
                  </select>
                )}
                {done && m.completed_at && <div className="text-xs text-primary">أُنجز في {hijri(m.completed_at.slice(0, 10))}</div>}
                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  {done ? (
                    <button onClick={() => patch(m.id, { status: "planned", completed_at: null })} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs"><RotateCcw className="h-3.5 w-3.5" /> إلغاء الإنجاز</button>
                  ) : (<>
                    <button onClick={() => { patch(m.id, { status: "done", completed_at: new Date().toISOString() }); setEdit(null); toast.success("تم تسجيل إنجاز الاجتماع"); }} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground"><CheckCircle2 className="h-3.5 w-3.5" /> تم الإنجاز</button>
                    <button onClick={() => setEdit(editing ? null : m.id)} className="rounded-lg border border-border px-3 py-1.5 text-xs">{editing ? "إنهاء التعديل" : "تعديل"}</button>
                  </>)}
                  <button onClick={() => remove(m.id)} className="ms-auto rounded-lg px-2 py-1.5 text-destructive"><Trash2 className="h-4 w-4" /></button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {view === "reports" && <PlcReports />}

      {view === "stats" && (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <p className="border-b border-border p-3 text-xs text-muted-foreground">تُحتسب الاجتماعات بحالة «تم الإنجاز» فقط، وتدخل تلقائيًا في مؤشرات التحفيز والتكريم.</p>
          {stats.map(({ t, total, done, led }) => (
            <div key={t.id} className="border-b border-border last:border-0">
              <button onClick={() => setOpenT(openT === t.id ? null : t.id)} className="flex w-full items-center gap-3 p-3 text-start hover:bg-muted/40">
                <span className="min-w-0 flex-1"><PersonIdentity name={t.full_name} tone={t.staff ? "gold" : "royal"} /></span>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">منجزة {ar(done.length)}</span>
                <span className="text-xs text-muted-foreground">إجمالي المشاركات {ar(total)}</span>
                {led > 0 && <span className="text-xs text-accent">قاد {ar(led)}</span>}
              </button>
              {openT === t.id && (
                <ul className="space-y-1 bg-muted/30 px-10 py-2 text-sm">
                  {rows.filter((r) => r.member_ids.includes(t.id) || r.leader_id === t.id).map((r) => (
                    <li key={r.id} className="flex gap-2"><span className="flex-1">{r.title}</span><span className="text-muted-foreground">{r.meeting_date ? hijri(r.meeting_date) : "—"}</span><span className={r.status === "done" ? "text-primary" : "text-muted-foreground"}>{r.status === "done" ? "منجز" : "مخطط"}</span></li>
                  ))}
                  {!total && <li className="text-muted-foreground">لا توجد مشاركات</li>}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {printing && createPortal(
        <div className="plc-root fixed inset-0 z-[100] overflow-auto bg-background p-4">
          <style>{`.plc-sheet{background:var(--print-paper);color:var(--print-ink);max-width:210mm;margin:auto;padding:10mm;box-sizing:border-box}.plc-groups{display:grid;gap:6mm}.plc-group{break-inside:avoid;page-break-inside:avoid}.plc-group table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10.5pt}.plc-group th,.plc-group td{border:1.2px solid var(--print-ink);padding:2.5mm 3mm;text-align:center;vertical-align:middle}.plc-group th{background:var(--royal-100);font-weight:700}.plc-title td{background:var(--royal-100);text-align:right;padding:2.5mm 3mm}.plc-title-name{font-size:11.5pt;font-weight:700}.plc-title-meta{margin-top:1mm;font-size:9pt;font-weight:400}.plc-member td{height:12mm}.plc-member-name{text-align:right!important;font-size:10.5pt;white-space:nowrap}.plc-leader-name{font-weight:700}.plc-leader-sign{display:block;margin-top:2mm;font-size:9pt;font-weight:400}.plc-sign-line{display:block;width:85%;margin:auto;border-bottom:1px dotted var(--print-ink);height:4mm}.plc-footer{margin-top:10mm;text-align:left;font-size:10.5pt;break-inside:avoid}
@media print{@page{size:A4 portrait;margin:10mm}body>*:not(.plc-root){display:none!important}.plc-root{position:static!important;padding:0!important;overflow:visible!important}.plc-noprint{display:none!important}.plc-sheet{padding:0;max-width:none}.plc-groups{gap:5mm}.plc-group table{font-size:9.5pt}.plc-group th,.plc-group td{padding:2mm 2.5mm}.plc-member td{height:10mm}}`}</style>

          <div className="plc-noprint mx-auto mb-3 flex max-w-[210mm] gap-2">
            <button onClick={() => printPage()} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">طباعة</button>
            <button onClick={() => setPrinting(false)} className="rounded-lg border border-border px-4 py-2 text-sm">إغلاق</button>
          </div>
          <div className="plc-sheet" dir="rtl">
            <PrintHeader title="خطة مجتمعات التعلم المهنية" />
            <div className="plc-groups">{rows.map((r) => {
                const members = r.member_ids.filter((id) => id !== r.leader_id);
                const ordered = r.leader_id ? [r.leader_id, ...members] : members;
                return (
                  <section className="plc-group" key={r.id}>
                    <table>
                      <colgroup><col style={{ width: "8%" }} /><col style={{ width: "57%" }} /><col style={{ width: "35%" }} /></colgroup>
                      <thead>
                        <tr className="plc-title"><td colSpan={3}><div className="plc-title-name">{r.title}</div><div className="plc-title-meta">{r.day_name}{r.meeting_date ? ` — ${hijri(r.meeting_date)} هـ — ${r.meeting_date} م` : ""}{r.status === "done" ? " — تم الإنجاز ✔" : ""}</div></td></tr>
                        <tr><th>م</th><th>اسم المعلم</th><th>التوقيع</th></tr>
                      </thead>
                      <tbody>{ordered.map((id, index) => {
                        const isLeader = id === r.leader_id;
                        return <tr className="plc-member" key={`${id}-${index}`}><td>{ar(index + 1)}</td><td className={`plc-member-name ${isLeader ? "plc-leader-name" : ""}`}>{isLeader ? `القائد: ${name(id)}` : name(id)}{isLeader && <span className="plc-leader-sign">توقيع القائد: ................................</span>}</td><td>{!isLeader && <span className="plc-sign-line" />}</td></tr>;
                      })}</tbody>
                    </table>
                  </section>
                );
              })}</div>

            <div className="plc-footer">مدير المدرسة: ............................ &nbsp; التوقيع: ............................</div>
          </div>
        </div>, document.body)}
    </div>
  );
}
