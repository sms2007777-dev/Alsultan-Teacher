import { useState } from "react";
import { ArrowRight, FileUp, Printer, Save, Trash2, X, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar, classLabel, DAYS, PERIODS, compareClasses, toneFor } from "@/lib/schedule-utils";
import { normalizeClass, saveTimetable, timetableClassKey, type TimetableSlot } from "@/lib/school-timetable";
import { syncClassPeriods } from "@/lib/class-sync";

type Teacher = { id: string; full_name: string; specialization: string };
export function ClassTimetables({ teachers, slots, reload, onImport }: { teachers: Teacher[]; slots: TimetableSlot[]; reload: () => Promise<void>; onImport: (c: { grade: string; section: string }) => void }) {
  const [selected, setSelected] = useState("");
  const [day, setDay] = useState(0);
  const [edit, setEdit] = useState<TimetableSlot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const classes = [...new Map(slots.map(s => { const c = normalizeClass(s.grade, s.section); return [timetableClassKey(c), c] as const; })).entries()].filter(([, c]) => c.grade && c.section).sort(([, a], [, b]) => compareClasses(a, b));
  const current = classes.find(([key]) => key === selected)?.[1];
  const mine = slots.filter(s => timetableClassKey(s) === selected);
  async function persist(remove = false) {
    if (!edit || busy) return;
    if (remove && !confirm("حذف هذه الحصة من جدول الفصل والمعلم؟")) return;
    setBusy(true); setError("");
    try {
      await saveTimetable(slots, remove ? [] : [edit], edit.id ? [edit.id] : []);
      await syncClassPeriods([...new Set([edit.teacher_id, slots.find(s => s.id === edit.id)?.teacher_id ?? ""].filter(Boolean))]);
      await reload(); setEdit(null);
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر الحفظ"); }
    finally { setBusy(false); }
  }
  return <section className="space-y-5">
    <div className="no-print flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">{current && <Button variant="outline" size="icon" aria-label="العودة للفصول" onClick={() => setSelected("")}><ArrowRight /></Button>}<h2 className="font-display text-2xl">{current ? `جدول ${classLabel(current.grade, current.section)}` : "جداول الفصول"}</h2></div>
      <div className="flex gap-2"><Button onClick={() => onImport(current ?? { grade: "", section: "" })}><FileUp />رفع جدول PDF</Button>{current && <Button variant="outline" onClick={() => printPage()}><Printer />طباعة / PDF</Button>}</div>
    </div>
    {!current ? <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{classes.map(([key, c]) => <Button key={key} variant="outline" onClick={() => { setSelected(key); setError(""); }} className="h-auto min-h-32 flex-col items-start whitespace-normal border-t-4 border-t-gold p-4 text-right"><CalendarDays className="text-primary" /><span className="font-display text-xl">{classLabel(c.grade, c.section)}</span><span className="text-xs text-muted-foreground">{ar(slots.filter(s => timetableClassKey(s) === key).length)} حصة أسبوعيًا</span></Button>)}{!classes.length && <p className="col-span-full py-12 text-center text-muted-foreground">لا توجد حصص مسجلة للفصول.</p>}</div> : <div className="schedule-print-page">
      <div className="print-only hidden schedule-print-head"><PrintHeader title={`جدول الفصل: ${classLabel(current.grade, current.section)}`} sub={`إجمالي الحصص: ${ar(mine.length)}`} /></div>
      <div className="no-print mb-3 flex gap-1 md:hidden">{DAYS.map((d, i) => <Button key={d} variant={day === i ? "default" : "ghost"} size="sm" className="min-w-0 flex-1 px-1" onClick={() => setDay(i)}>{d}</Button>)}</div>
      <div className="grid gap-3 md:hidden no-print">{PERIODS.map(p => { const found = mine.filter(s => s.day === day && s.period === p); const s = found[0]; return <Button key={p} variant="outline" className="h-auto min-h-20 justify-start whitespace-normal p-3 text-right" onClick={() => { setError(""); setEdit(s ?? { teacher_id: "", day, period: p, subject: "", ...current }); }}><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold/15 font-bold text-primary">{ar(p)}</span><span className="min-w-0"><b className="block">{s?.subject || "إضافة حصة"}</b><span className="text-xs text-muted-foreground">{found.map(x => teachers.find(t => t.id === x.teacher_id)?.full_name ?? "—").join(" / ")}</span>{found.length > 1 && <span className="block text-destructive">تعارض محفوظ سابقًا</span>}</span></Button>; })}</div>
      <div className="schedule-print-grid hidden md:block print:block"><table className="w-full table-fixed border-collapse text-sm"><thead><tr><th className="w-24 border border-border p-3">اليوم</th>{PERIODS.map(p => <th key={p} className="border border-border p-3 text-gold">{ar(p)}</th>)}</tr></thead><tbody>{DAYS.map((d, i) => <tr key={d}><th className="border border-border p-2 font-display text-primary">{d}</th>{PERIODS.map(p => { const found = mine.filter(s => s.day === i && s.period === p); const s = found[0]; return <td key={p} className="border border-border p-1 align-top"><Button variant="ghost" aria-label={`${d} الحصة ${p}`} className={`h-24 w-full flex-col gap-1 whitespace-normal px-1 text-center ${s ? toneFor(s.subject) : "text-muted-foreground"}`} onClick={() => { setError(""); setEdit(s ?? { teacher_id: "", day: i, period: p, subject: "", ...current }); }}><span className="font-bold">{s?.subject || "—"}</span><span className="text-xs">{found.map(x => teachers.find(t => t.id === x.teacher_id)?.full_name ?? "—").join(" / ")}</span>{found.length > 1 && <span className="text-xs text-destructive">تعارض</span>}</Button></td>; })}</tr>)}</tbody></table></div>
    </div>}
    {edit && <div className="no-print fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4"><div role="dialog" aria-label="تعديل حصة الفصل" className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-5"><div className="flex justify-between"><h3 className="font-display text-xl">{DAYS[edit.day]} · الحصة {ar(edit.period)}</h3><Button disabled={busy} variant="ghost" size="icon" aria-label="إغلاق" onClick={() => setEdit(null)}><X /></Button></div><label className="block text-sm">المعلم<select aria-label="المعلم" className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2" value={edit.teacher_id} onChange={e => setEdit({ ...edit, teacher_id: e.target.value })}><option value="">اختر المعلم</option>{teachers.map(t => <option key={t.id} value={t.id}>{t.full_name}{slots.some(s => s.id !== edit.id && s.teacher_id === t.id && s.day === edit.day && s.period === edit.period) ? " — لديه حصة أخرى" : ""}</option>)}</select></label><label className="block text-sm">المادة<input aria-label="المادة" maxLength={60} className="mt-1 h-10 w-full rounded-md border border-border bg-background px-2" value={edit.subject} onChange={e => setEdit({ ...edit, subject: e.target.value })} /></label>{error && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{error}</p>}<div className="flex justify-between">{edit.id ? <Button disabled={busy} variant="ghost" onClick={() => persist(true)}><Trash2 />حذف الحصة</Button> : <span />}<Button disabled={busy} onClick={() => persist()}><Save />{busy ? "جارٍ الحفظ…" : "حفظ"}</Button></div></div></div>}
  </section>;
}