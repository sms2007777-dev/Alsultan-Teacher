import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarDays, LockKeyhole } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { TimetableNotifications } from "@/components/timetable-notifications";
import { Button } from "@/components/ui/button";
import { ar, classLabel, DAYS, PERIODS } from "@/lib/schedule-utils";
import { compareGradeLabels } from "@/lib/grade-order";

export const Route = createFileRoute("/timetable-view")({
  head: () => ({ meta: [
    { title: "عرض الجدول المدرسي | منصة السلطان" }, { name: "description", content: "عرض الجدول المدرسي للقراءة فقط لحسابات المعلمين والطلاب المسجلة." },
    { property: "og:title", content: "عرض الجدول المدرسي | منصة السلطان" }, { property: "og:description", content: "جدول قراءة فقط بحساب مسجل دون صلاحية تعديل." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: ReadonlyTimetable,
});

type Row = { teacher_name: string; day: number; period: number; subject: string; grade: string; section: string };
function ReadonlyTimetable() {
  const [state, setState] = useState<"loading" | "anonymous" | "ready">("loading");
  const [rows, setRows] = useState<Row[]>([]);
  const [kind, setKind] = useState<"class" | "teacher">("class");
  const [query, setQuery] = useState("");
  useEffect(() => { void (async () => { const { data: auth } = await supabase.auth.getUser(); if (!auth.user) { setState("anonymous"); return; } const { data, error } = await supabase.rpc("timetable_readonly_view"); if (!error) setRows((data ?? []) as Row[]); setState("ready"); })(); }, []);
  const options = useMemo(() => [...new Set(rows.map((row) => kind === "class" ? classLabel(row.grade, row.section) : row.teacher_name))].sort(kind === "class" ? compareGradeLabels : (a, b) => a.localeCompare(b, "ar")), [rows, kind]);
  const selected = options.includes(query) ? query : options[0] ?? "";
  const visible = rows.filter((row) => (kind === "class" ? classLabel(row.grade, row.section) : row.teacher_name) === selected);
  if (state === "anonymous") return <main dir="rtl" className="flex min-h-screen items-center justify-center bg-background p-5"><div className="max-w-md rounded-xl border border-border bg-card p-8 text-center"><LockKeyhole className="mx-auto mb-4 h-10 w-10 text-primary" /><h1 className="font-display text-2xl">الجدول متاح بحساب مسجل</h1><p className="mt-3 text-sm leading-7 text-muted-foreground">سجّل الدخول بحساب المعلم أو الطالب لعرض الجدول. لا يحتوي هذا الرابط على صلاحية تعديل.</p><Link to="/"><Button className="mt-5">تسجيل الدخول</Button></Link></div></main>;
  return <main dir="rtl" className="min-h-screen bg-background p-4 sm:p-8"><div className="mx-auto max-w-6xl"><div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3"><div><h1 className="font-display text-2xl">الجدول المدرسي</h1><p className="text-sm text-muted-foreground">قراءة فقط · يتم التحديث عند فتح الصفحة</p></div><TimetableNotifications /></div>
    {state === "loading" ? <p className="text-center text-muted-foreground">جارٍ تحميل الجدول…</p> : <section className="rounded-xl border border-border bg-card p-3 sm:p-5"><div className="no-print mb-4 grid gap-2 sm:grid-cols-2"><select aria-label="نوع العرض" className="h-10 rounded-lg border border-border bg-background px-3" value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); setQuery(""); }}><option value="class">جدول الفصل</option><option value="teacher">جدول المعلم</option></select><select aria-label="اختيار الجدول" className="h-10 rounded-lg border border-border bg-background px-3" value={selected} onChange={(event) => setQuery(event.target.value)}>{options.map((option) => <option key={option}>{option}</option>)}</select></div>
      <PrintHeader title={selected ? `جدول ${selected}` : "الجدول المدرسي"} sub="نسخة قراءة فقط" />
      <div className="overflow-x-auto"><table className="w-full min-w-[700px] table-fixed border-collapse text-center text-xs"><thead><tr><th className="border border-border bg-muted p-2">الحصة</th>{DAYS.map((day) => <th key={day} className="border border-border bg-primary/10 p-2">{day}</th>)}</tr></thead><tbody>{PERIODS.map((period) => <tr key={period}><th className="border border-border bg-muted p-2">الحصة {ar(period)}</th>{DAYS.map((_, day) => { const cell = visible.filter((row) => row.day === day && row.period === period); return <td key={day} className="h-16 border border-border p-2">{cell.map((row, index) => <div key={index}><strong>{row.subject}</strong><div className="mt-1 text-muted-foreground">{kind === "class" ? row.teacher_name : classLabel(row.grade, row.section)}</div></div>)}</td>; })}</tr>)}</tbody></table></div>
      {!rows.length && <p className="py-8 text-center text-sm text-muted-foreground">لا يوجد جدول معتمد منشور حاليًا.</p>}
    </section>}
    <div className="no-print mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground"><CalendarDays className="h-4 w-4" />للتحديث أعد فتح الصفحة بعد إشعار تغيير الجدول.</div>
  </div></main>;
}
