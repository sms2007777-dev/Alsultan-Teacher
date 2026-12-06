import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, CheckCircle2, Copy, Download, FileSpreadsheet, Link2, Printer, Scale, UserMinus } from "lucide-react";
import { Link } from "@tanstack/react-router";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { TimetableAuditGate } from "@/components/timetable-test-panel";
import { SubsTab, type ScheduleSlot, type ScheduleTeacher } from "@/routes/_authenticated/schedule";
import type { TimetableData } from "./timetable-workspace";
import type { TimetableAudit } from "@/lib/timetable-audit";
import type { BuilderCard, BuilderRules } from "@/lib/timetable-builder";
import { fairnessReport } from "@/lib/timetable-fairness";
import { subjectDayDistribution, teacherLoadReports } from "@/lib/timetable-reporting";
import { printPage } from "@/lib/print";
import { ar } from "@/lib/schedule-utils";
import { safeSpreadsheetCell } from "@/lib/spreadsheet-security";

type Year = { id: string; name: string; school_name: string; principal_name: string; logo_url: string };
type Kind = "section" | "teacher" | "master" | "room" | "subject" | "stats" | "fairness" | "substitutions";
type Pending = "print" | "pdf" | "excel";
const input = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm";
const tabs: [Kind, string][] = [["section", "الفصول"], ["teacher", "المعلمون"], ["master", "الجدول العام"], ["room", "القاعات"], ["subject", "المواد"], ["stats", "الإحصاءات"], ["fairness", "العدالة"], ["substitutions", "الانتظار والاحتياط"]];
const cellText = (value: string | number) => safeSpreadsheetCell(value);

function SubstitutionReport() {
  const [teachers, setTeachers] = useState<ScheduleTeacher[]>([]), [slots, setSlots] = useState<ScheduleSlot[]>([]), [loading, setLoading] = useState(true);
  const load = useCallback(async () => { const [t, s] = await Promise.all([supabase.from("teachers").select("id,full_name,specialization,no_substitution,phone"), supabase.from("teacher_schedule").select("id,teacher_id,day,period,subject,grade,section")]); setTeachers(t.data ?? []); setSlots(s.data ?? []); setLoading(false); }, []);
  useEffect(() => { void load(); }, [load]);
  return <div className="rounded-xl border border-border bg-card p-3"><div className="no-print mb-3 rounded-lg bg-info/10 p-3 text-xs leading-6 text-info">يستخدم هذا القسم الجدول المعتمد والغياب وسجل الانتظار الحالي. الاقتراح يستبعد المشغول والغائب، ويراعي الأقل عبئًا، ثم تحفظ التغطية في السجل المشترك.</div>{loading ? <p className="p-6 text-center text-sm text-muted-foreground">جارٍ تحميل الانتظار…</p> : <SubsTab teachers={teachers} slots={slots} reload={load} />}</div>;
}

export function TimetableReports({ y, d, audit, engine }: { y: Year; d: TimetableData; audit: TimetableAudit; engine: { cards: BuilderCard[]; rules: BuilderRules } }) {
  const [kind, setKind] = useState<Kind>("section"), [id, setId] = useState(""), [pending, setPending] = useState<Pending | null>(null);
  const days = d.days.filter((day) => day.active).sort((a, b) => a.day_index - b.day_index), periods = [...d.periods].sort((a, b) => a.period_no - b.period_no);
  const subjectNames = useMemo(() => new Map(d.subjects.map((subject) => [subject.id, subject.name])), [d.subjects]);
  const teacherNames = useMemo(() => new Map(d.teachers.map((teacher) => [teacher.id, teacher.full_name])), [d.teachers]);
  const sectionNames = useMemo(() => new Map(d.sections.map((section) => [section.id, `${d.grades.find((grade) => grade.id === section.grade_id)?.name ?? ""} ${section.name}`])), [d.sections, d.grades]);
  const roomNames = useMemo(() => new Map(d.rooms.map((room) => [room.id, room.name])), [d.rooms]);
  const cardOf = useCallback((id: string) => d.cards.find((card) => card.id === id), [d.cards]);
  const teacherOf = useCallback((slot: TimetableData["slots"][number], card: TimetableData["cards"][number]) => slot.tt_teacher_id ?? card.tt_teacher_id, []);
  const roomOf = useCallback((slot: TimetableData["slots"][number], card: TimetableData["cards"][number]) => slot.room_id ?? card.room_id ?? d.subjects.find((subject) => subject.id === card.subject_id)?.room_id ?? null, [d.subjects]);
  const list = kind === "section" ? d.sections.map((section) => [section.id, sectionNames.get(section.id) ?? ""] as [string, string]) : kind === "teacher" ? d.teachers.map((teacher) => [teacher.id, teacher.full_name] as [string, string]) : kind === "room" ? d.rooms.map((room) => [room.id, room.name] as [string, string]) : kind === "subject" ? d.subjects.map((subject) => [subject.id, subject.name] as [string, string]) : [];
  const current = id || list[0]?.[0] || "";
  const selectedName = list.find(([key]) => key === current)?.[1] ?? "";
  const title = kind === "stats" ? "إحصاءات الجدول" : kind === "fairness" ? "تقرير العدالة" : kind === "master" ? "الجدول العام" : `${kind === "section" ? "جدول الفصل" : kind === "teacher" ? "جدول المعلم" : kind === "room" ? "جدول القاعة" : "جدول المادة"} ${selectedName}`;
  const cells = useCallback((day: number, period: number) => d.slots.filter((slot) => { const card = cardOf(slot.card_id); if (!card || slot.day !== day || slot.period !== period) return false; if (kind === "master") return true; if (kind === "section") return card.section_id === current; if (kind === "teacher") return teacherOf(slot, card) === current; if (kind === "room") return roomOf(slot, card) === current; if (kind === "subject") return card.subject_id === current; return false; }), [d.slots, kind, current, cardOf, teacherOf, roomOf]);
  const displayCell = (slot: TimetableData["slots"][number]) => { const card = cardOf(slot.card_id); if (!card) return null; const teacher = teacherNames.get(teacherOf(slot, card) ?? "") ?? "بلا معلم", section = sectionNames.get(card.section_id) ?? "", room = roomNames.get(roomOf(slot, card) ?? "") ?? ""; return { card, teacher, section, room, subject: subjectNames.get(card.subject_id) ?? "" }; };
  const loadRows = useMemo(() => teacherLoadReports(engine.cards, d.slots, d.teachers.map((teacher) => ({ id: teacher.id, name: teacher.full_name, maxLoad: teacher.max_load, reduction: d.roles.filter((role) => role.tt_teacher_id === teacher.id).reduce((sum, role) => sum + role.reduction, 0) })), engine.rules), [engine.cards, engine.rules, d.slots, d.teachers, d.roles]);
  const fair = useMemo(() => fairnessReport(engine.cards, d.slots, d.teachers.map((teacher) => ({ id: teacher.id, name: teacher.full_name, isVacant: teacher.is_vacant })), engine.rules, { maxLateWeekly: d.fair?.max_late_weekly ?? null, maxLateConsecutive: d.fair?.max_late_consecutive ?? null, maxGaps: d.fair?.max_gaps ?? null, minAttendanceDays: d.fair?.min_attendance_days ?? null }), [engine.cards, engine.rules, d.slots, d.teachers, d.fair]);
  const distribution = subjectDayDistribution(engine.cards, d.slots, days.map((day) => day.day_index));

  function tableData(): (string | number)[][] {
    if (kind === "stats") return [["المعلم", "المسند", "الموزع", "الصافي", "المتبقي", "الحصص الفارغة", "أيام الحضور"], ...loadRows.map((row) => [row.teacherName, row.assigned, row.placed, row.netLoad, row.remaining, row.gaps, row.attendanceDays]), [], ["توزيع المواد", ...days.map((day) => day.name), "الإجمالي"], ...d.subjects.map((subject) => { const row = distribution.find((item) => item.subjectId === subject.id); return [subject.name, ...days.map((_, index) => row?.counts[index] ?? 0), row?.total ?? 0]; })];
    if (kind === "fairness") return [["المعلم", "الأولى", "السادسة", "السابعة", "الفارغة", "أيام الحضور", "أقصى متتالية", "التقييم"], ...fair.rows.map((row) => [row.teacherName, row.first, row.sixth, row.seventh, row.gaps, row.attendance, row.maxConsecutive, row.evaluation])];
    return [["اليوم", ...periods.map((period) => period.name)], ...days.map((day) => [day.name, ...periods.map((period) => cells(day.day_index, period.period_no).map((slot) => { const item = displayCell(slot); if (!item) return ""; return kind === "section" ? `${item.subject} — ${item.teacher}` : kind === "teacher" ? `${item.subject} — ${item.section}` : `${item.subject} — ${item.section} — ${item.teacher}${item.room ? ` — ${item.room}` : ""}`; }).filter(Boolean).join(" | "))])];
  }
  function exportExcel() {
    const schoolRows: (string | number)[][] = [["المملكة العربية السعودية — وزارة التعليم"], [y.school_name || "مدرسة طارق بن زياد"], ["العام الدراسي", y.name], ["مدير المدرسة", y.principal_name || "—"], [title], []];
    const rows = [...schoolRows, ...tableData()].map((row) => row.map((value) => typeof value === "string" ? cellText(value) : value));
    const sheet = XLSX.utils.aoa_to_sheet(rows); sheet["!cols"] = [{ wch: 24 }, ...periods.map(() => ({ wch: 28 }))];
    const book = XLSX.utils.book_new(); book.Workbook = { Views: [{ RTL: true }] }; XLSX.utils.book_append_sheet(book, sheet, "تقرير الجدول"); XLSX.writeFile(book, `${title}.xlsx`); toast.success("نُزّل ملف Excel بالترويسة وبيانات التقرير");
  }
  function execute(action: Pending) { if (action === "excel") exportExcel(); else { if (action === "pdf") toast.info("من نافذة الطباعة اختر «حفظ بتنسيق PDF»."); void printPage(); } }
  function request(action: Pending) { if (audit.ready) execute(action); else setPending(action); }
  async function copyReadonly() { try { await navigator.clipboard.writeText(`${window.location.origin}/timetable-view`); toast.success("نُسخ رابط القراءة؛ يفتح بحساب معلم أو طالب مسجل فقط"); } catch { toast.error("تعذر النسخ؛ افتح رابط القراءة وانسخه من المتصفح"); } }

  return <div dir="rtl" className="space-y-4">
    <div className="no-print rounded-xl border border-border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-display text-2xl">التقارير</h2><p className="mt-1 text-sm text-muted-foreground">تقارير العام {y.name} من بيانات المسودة المحفوظة</p></div><div className="flex flex-wrap gap-2"><Link to="/schedule/builder" search={{ s: "test" }}><Button variant="outline"><CheckCircle2 className="h-4 w-4" />اختبار الجدول</Button></Link><Link to="/timetable-view"><Button variant="outline"><Link2 className="h-4 w-4" />رابط القراءة</Button></Link><Button variant="outline" onClick={() => void copyReadonly()}><Copy className="h-4 w-4" />نسخ الرابط</Button></div></div>
      <div className="mt-4 flex gap-1 overflow-x-auto rounded-lg bg-muted p-1" role="tablist" aria-label="أنواع تقارير الجدول">{tabs.map(([key, label]) => <Button variant="ghost" role="tab" aria-selected={kind === key} key={key} className={`shrink-0 ${kind === key ? "bg-background text-primary" : ""}`} onClick={() => { setKind(key); setId(""); }}>{key === "stats" && <BarChart3 className="h-4 w-4" />}{key === "fairness" && <Scale className="h-4 w-4" />}{key === "substitutions" && <UserMinus className="h-4 w-4" />}{label}</Button>)}</div>
      {kind !== "substitutions" && <div className="mt-3 flex flex-wrap items-end justify-between gap-3"><label className="w-full max-w-sm text-sm">{list.length > 0 && <><span className="mb-1 block">اختيار التقرير</span><select aria-label="اختيار التقرير" className={input} value={current} onChange={(event) => setId(event.target.value)}>{list.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></>}</label><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => request("excel")}><FileSpreadsheet className="h-4 w-4" />Excel</Button><Button variant="outline" onClick={() => request("pdf")}><Download className="h-4 w-4" />PDF</Button><Button onClick={() => request("print")}><Printer className="h-4 w-4" />طباعة</Button></div></div>}
    </div>
    {kind === "substitutions" ? <SubstitutionReport /> : <section className="rounded-xl border border-border bg-card p-3 sm:p-5"><style>{`@media print{@page{size:A4 landscape;margin:8mm}.no-print,header,nav{display:none!important}.report-table{font-size:8px!important}.report-table td,.report-table th{padding:3px!important}}`}</style><div data-school-stamp-target><div className="flex items-center justify-center gap-3">{y.logo_url && <img src={y.logo_url} alt="شعار المدرسة" className="h-14 w-14 object-contain" />}<span className="text-sm font-semibold">{y.school_name}</span></div><PrintHeader title={title} sub={`${y.name} · مدير المدرسة: ${y.principal_name || "—"}`} />
      {kind === "stats" ? <StatsView d={d} days={days} loadRows={loadRows} distribution={distribution} /> : kind === "fairness" ? <FairnessView report={fair} /> : <div className="overflow-x-auto"><table className="report-table w-full min-w-[720px] table-fixed border-collapse text-center text-xs"><thead><tr><th className="border border-border bg-muted p-2">اليوم</th>{periods.map((period) => <th key={period.id} className="border border-border bg-primary/10 p-2">{period.name}<div className="text-[9px] font-normal" dir="ltr">{period.start_time}</div></th>)}</tr></thead><tbody>{days.map((day) => <tr key={day.id}><th className="border border-border bg-muted p-2">{day.name}</th>{periods.map((period) => <td key={period.id} className="min-h-14 border border-border p-1 align-top">{cells(day.day_index, period.period_no).map((slot, index) => { const item = displayCell(slot); if (!item) return null; return <div key={index} className="mb-1 rounded bg-primary/5 p-1"><strong>{item.subject}</strong><div>{kind === "section" ? item.teacher : item.section}</div>{kind !== "section" && kind !== "teacher" && <div className="text-[9px] text-muted-foreground">{item.teacher}{item.room ? ` · ${item.room}` : ""}</div>}</div>; })}</td>)}</tr>)}</tbody></table></div>}
    </div></section>}
    <TimetableAuditGate open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null); }} audit={audit} action={pending === "excel" ? "export" : "print"} onConfirm={() => { if (pending) execute(pending); setPending(null); }} />
  </div>;
}

type LoadRows = ReturnType<typeof teacherLoadReports>;
function StatsView({ d, days, loadRows, distribution }: { d: TimetableData; days: TimetableData["days"]; loadRows: LoadRows; distribution: ReturnType<typeof subjectDayDistribution> }) {
  return <div className="space-y-6"><div><h3 className="mb-3 font-display text-lg">الأنصبة والحصص الفارغة</h3><div className="overflow-x-auto"><table className="w-full min-w-[760px] border-collapse text-center text-xs"><thead><tr className="bg-primary/10">{["المعلم", "المسند", "الموزع", "الصافي", "المتبقي", "الفارغة", "أيام الحضور"].map((label) => <th key={label} className="border border-border p-2">{label}</th>)}</tr></thead><tbody>{loadRows.map((row) => <tr key={row.teacherId}><td className="border border-border p-2 text-right font-semibold">{row.teacherName}</td>{[row.assigned, row.placed, row.netLoad, row.remaining, row.gaps, row.attendanceDays].map((value, index) => <td key={index} className={`border border-border p-2 ${index === 3 && value < 0 ? "bg-destructive/10 text-destructive" : ""}`}>{ar(value)}</td>)}</tr>)}</tbody></table></div></div><div><h3 className="mb-3 font-display text-lg">توزيع المواد على الأيام</h3><div className="overflow-x-auto"><table className="w-full min-w-[650px] border-collapse text-center text-xs"><thead><tr className="bg-primary/10"><th className="border border-border p-2">المادة</th>{days.map((day) => <th key={day.id} className="border border-border p-2">{day.name}</th>)}<th className="border border-border p-2">الإجمالي</th></tr></thead><tbody>{d.subjects.map((subject) => { const row = distribution.find((item) => item.subjectId === subject.id); return <tr key={subject.id}><td className="border border-border p-2 text-right font-semibold">{subject.name}</td>{days.map((day, index) => <td key={day.id} className="border border-border p-2">{ar(row?.counts[index] ?? 0)}</td>)}<td className="border border-border p-2 font-bold">{ar(row?.total ?? 0)}</td></tr>; })}</tbody></table></div></div></div>;
}
function FairnessView({ report }: { report: ReturnType<typeof fairnessReport> }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[850px] border-collapse text-center text-xs"><thead><tr className="bg-primary/10">{["المعلم", "الأولى", "السادسة", "السابعة", "الفارغة", "أيام الحضور", "أقصى متتالية", "التقييم"].map((label) => <th key={label} className="border border-border p-2">{label}</th>)}</tr></thead><tbody>{report.rows.map((row) => <tr key={row.teacherId}><td className="border border-border p-2 text-right font-semibold">{row.teacherName}</td>{[row.first, row.sixth, row.seventh, row.gaps, row.attendance, row.maxConsecutive].map((value, index) => <td key={index} className="border border-border p-2">{ar(value)}</td>)}<td className={`border border-border p-2 ${row.evaluation === "عادل" ? "text-success" : row.evaluation === "مرتفع" ? "text-warning" : "text-destructive"}`}>{row.evaluation}{row.violations.length > 0 && <div className="text-[9px]">{row.violations.join("؛ ")}</div>}</td></tr>)}</tbody></table></div>;
}
