import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, FileDown, Pencil, Save, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { pickAssignment, slotKey } from "@/lib/class-sync";
import { classLabel } from "@/lib/schedule-utils";

export const Route = createFileRoute("/_authenticated/users_/classes_/$classId")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "إسناد الفصل | منصة السلطان المدرسية" },
      { name: "description", content: "المواد المسندة لفصل دراسي وعدد حصصها ومعلميها مع تقرير قابل للطباعة." },
      { property: "og:title", content: "إسناد الفصل | منصة السلطان المدرسية" },
      { property: "og:description", content: "المواد المسندة لفصل دراسي وعدد حصصها ومعلميها." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ClassAssignmentsPage,
});

type Cls = { id: string; academic_year: string; grade: string; section: string; name: string };
type Asg = { fromSchedule?: boolean; id: string; subject: string; periods: number; teacher_id: string; teachers: { full_name: string } | null };
const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });

function ClassAssignmentsPage() {
  const { classId } = Route.useParams();
  const [cls, setCls] = useState<Cls | null>(null);
  const [rows, setRows] = useState<Asg[]>([]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function load() {
    const { data: c } = await supabase.from("classes").select("id, academic_year, grade, section, name").eq("id", classId).maybeSingle();
    setCls(c);
    if (!c) return;
    const { data } = await supabase.from("teacher_assignments")
      .select("id, subject, periods, teacher_id, teachers(full_name)")
      .eq("grade", c.grade).eq("section", c.section).order("subject");
    const base = (data ?? []) as Asg[];
    // الجدول المدرسي هو المصدر: أعداد الحصص تُحتسب منه مباشرة وتظهر المواد المجدولة غير المسندة
    const { data: sl } = await supabase.from("teacher_schedule").select("teacher_id, grade, section, subject, teachers(full_name)").eq("section", c.section);
    const mine = (sl ?? []).filter((s) => slotKey(s.grade, s.section, "") === slotKey(c.grade, c.section, ""));
    const byT = new Map<string, Asg[]>();
    base.forEach((r) => byT.set(r.teacher_id, [...(byT.get(r.teacher_id) ?? []), r]));
    const cnt = new Map<string, { n: number; teacher_id: string; subject: string; name: string }>();
    mine.forEach((s) => {
      const hit = pickAssignment(byT.get(s.teacher_id) ?? [], s.subject);
      const key = hit ? `a:${hit.id}` : `${s.teacher_id}|${s.subject}`;
      const cur = cnt.get(key);
      cnt.set(key, { n: (cur?.n ?? 0) + 1, teacher_id: s.teacher_id, subject: s.subject, name: (s as { teachers: { full_name: string } | null }).teachers?.full_name ?? "" });
    });
    const merged: Asg[] = base.map((r) => {
      const c2 = cnt.get(`a:${r.id}`);
      return c2 ? { ...r, periods: c2.n, fromSchedule: true } : r;
    });
    cnt.forEach((v, k) => { if (!k.startsWith("a:")) merged.push({ id: `sch:${k}`, subject: v.subject, periods: v.n, teacher_id: v.teacher_id, teachers: { full_name: v.name }, fromSchedule: true }); });
    setRows(merged);
  }
  useEffect(() => { load(); }, [classId]);

  const subjects = Array.from(new Set(rows.map((r) => r.subject)));
  const total = rows.reduce((s, r) => s + (r.periods || 0), 0);

  async function save() {
    setBusy(true); setMsg("");
    const changed = rows.filter((r) => !r.fromSchedule && draft[r.id] !== undefined && draft[r.id] !== r.periods);
    for (const r of changed) {
      const { error } = await supabase.from("teacher_assignments").update({ periods: draft[r.id]! }).eq("id", r.id);
      if (error) { setMsg("تعذّر الحفظ: " + error.message); setBusy(false); return; }
    }
    setBusy(false); setEditing(false); setDraft({}); load();
  }

  const title = cls ? `${classLabel(cls.grade, cls.section)}${cls.name ? ` (${cls.name})` : ""}` : "";

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <style>{`@media print {
        @page{size:A4 portrait;margin:12mm 14mm}
        html,body{width:100%!important;height:auto!important;background:var(--print-paper)!important;overflow:visible!important}
        body{color:var(--print-ink)!important;font-size:10pt!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .no-print{display:none!important}.print-only{display:block!important}
        main{width:100%!important;max-width:none!important;margin:0!important;padding:0!important}
        .class-print-page{width:100%!important;max-width:100%!important;border:1px solid var(--print-rule)!important;background:var(--print-paper)!important;color:var(--print-ink)!important;padding:8mm!important;box-sizing:border-box!important}
        .class-print-page>div,.class-print-page table,.class-print-page thead,.class-print-page tbody,.class-print-page tfoot,.class-print-page tr{background:var(--print-paper)!important}
        .class-print-head{margin:0 0 5mm!important;padding-bottom:3mm!important;border-bottom:1px solid var(--print-rule)!important}
        .class-print-head img{height:14mm!important;width:auto!important}
        .class-print-page table{width:100%!important;min-width:0!important;table-layout:fixed!important;border-collapse:collapse!important}
        .class-print-page th,.class-print-page td{border:1px solid var(--print-rule)!important;padding:2.5mm!important;color:var(--print-ink)!important;font-size:9pt!important;white-space:normal!important;overflow-wrap:anywhere!important}
        .class-print-page th:first-child{width:10%!important}.class-print-page th:last-child{width:18%!important}
      }`}</style>
      <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <Link to="/users/classes" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الفصول <span className="mx-1">/</span> <span className="font-medium text-foreground">إسناد الفصل</span></div>
        </div>
      </header>
      <main className="class-print-page mx-auto max-w-5xl px-5 pb-16 pt-8 sm:px-8">
        <div className="class-print-head print-only mb-4 hidden text-center">
          <PrintHeader title="تقرير إسناد المواد" />
        </div>
        {!cls ? <p className="text-muted-foreground">جارٍ التحميل…</p> : (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl">{title}</h1>
                <p className="mt-1 text-sm text-muted-foreground">العام الدراسي {cls.academic_year} · {ar(subjects.length)} مادة · {ar(total)} حصة أسبوعيًا</p>
              </div>
              <div className="no-print flex gap-2">
                {editing ? (
                  <>
                    <button onClick={save} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60"><Save className="h-4 w-4" />{busy ? "جارٍ الحفظ…" : "حفظ"}</button>
                    <button onClick={() => { setEditing(false); setDraft({}); }} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-4 text-sm"><X className="h-4 w-4" />إلغاء</button>
                  </>
                ) : (
                  <button onClick={() => setEditing(true)} disabled={!rows.length} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-bold text-primary hover:border-gold disabled:opacity-50"><Pencil className="h-4 w-4" />تعديل الأعداد</button>
                )}
                <button onClick={() => printPage()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-gold px-4 text-sm font-bold text-primary-foreground"><FileDown className="h-4 w-4" />تقرير PDF</button>
              </div>
            </div>
            {msg && <p className="mb-3 text-sm text-destructive">{msg}</p>}
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>{["م", "المادة", "المعلم", "عدد الحصص"].map((h) => <th key={h} className="p-3 text-right">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {!rows.length ? <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">لا توجد مواد مسندة لهذا الفصل بعد.</td></tr>
                    : rows.map((r, i) => (
                      <tr key={r.id} className="border-t border-border">
                        <td className="p-3 font-bold text-gold">{ar(i + 1)}</td>
                        <td className="p-3 font-medium">{r.subject}</td>
                        <td className="p-3">{r.teachers?.full_name ?? "—"}</td>
                        <td className="p-3">
                          {editing && !r.fromSchedule ? (
                            <input type="number" min={0} max={40} value={draft[r.id] ?? r.periods}
                              onChange={(e) => setDraft({ ...draft, [r.id]: Math.max(0, Math.min(40, Number(e.target.value) || 0)) })}
                              className="h-9 w-20 rounded-md border border-border bg-background px-2 text-center" aria-label={`عدد حصص ${r.subject}`} />
                          ) : <span className="font-bold">{ar(r.periods)}{r.fromSchedule && <span className="no-print mr-2 rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-bold text-gold">من الجدول</span>}</span>}
                        </td>
                      </tr>
                    ))}
                </tbody>
                {!!rows.length && (
                  <tfoot><tr className="border-t-2 border-gold/40 bg-muted/30 font-bold"><td colSpan={3} className="p-3">الإجمالي</td><td className="p-3">{ar(total)}</td></tr></tfoot>
                )}
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
