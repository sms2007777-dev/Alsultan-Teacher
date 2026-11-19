import { useEffect, useMemo, useRef, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowDownUp, Check, ChevronDown, History, Loader2, Printer, Save, Sparkles, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar, classLabel, PERIODS } from "@/lib/schedule-utils";
import { ROTATION_GRADES, rotationClassGroups, resizeRotation, previousRotation, rankRotationTeachers, repeatsFirstPeriod, rotationErrors, suggestRotation, type RotationDay, type RotationEntry } from "@/lib/merged-class-rotation";
import type { Json } from "@/integrations/supabase/types";

const emptyRows = (periods: number[]): RotationEntry[] => periods.map(period => ({ period, classes: [], teacher_id: "", teacher_name: "" }));
const dateToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
const options = {
  queryKey: ["merged-class-rotation-data"],
  queryFn: async () => {
    const [days, teachers, classes, slots, periods] = await Promise.all([
      supabase.from("merged_class_rotations").select("*").order("rotation_date", { ascending: false }),
      supabase.from("teachers").select("id,full_name"),
      supabase.from("classes").select("grade,section,academic_year"),
      supabase.from("teacher_schedule").select("grade,section,period"),
      supabase.from("school_periods").select("period_no"),
    ]);
    for (const result of [days, teachers, classes, slots, periods]) if (result.error) throw new Error(result.error.message);
    return { history: (days.data ?? []).map(d => ({ ...d, entries: d.entries as unknown as RotationEntry[] })), teachers: teachers.data ?? [], classes: classes.data ?? [], slots: slots.data ?? [], periods: [...new Set([...PERIODS, ...(periods.data ?? []).map(p => p.period_no), ...(slots.data ?? []).map(p => p.period)])].sort((a, b) => a - b) };
  },
};

export function MergedClassRotation() {
  const { data } = useSuspenseQuery(options);
  const [history, setHistory] = useState<RotationDay[]>(data.history);
  const [date, setDate] = useState(dateToday);
  const [year, setYear] = useState("1448");
  const [rows, setRows] = useState<RotationEntry[]>(() => {
    const saved = data.history.find(d => d.rotation_date === dateToday())?.entries ?? [];
    return saved.length ? resizeRotation(saved, Math.max(...saved.map(e => e.period))) : emptyRows(data.periods);
  });
  const [sectionCounts, setSectionCounts] = useState([4, 4, 4, 4, 4, 4]);
  const [periodCount, setPeriodCount] = useState(() => String(rows.length));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const locked = useRef(false);
  const previous = previousRotation(history, date, year);
  const repeated = repeatsFirstPeriod(rows, previous);
  const classGroups = useMemo(() => rotationClassGroups(sectionCounts), [sectionCounts]);
  const past = history.filter(d => d.rotation_date < date && d.academic_year === year);
  const totals = rankRotationTeachers(data.teachers, history, date, year, 0, rows);

  function change(period: number, patch: Partial<RotationEntry>) {
    setRows(current => current.map(r => r.period === period ? { ...r, ...patch } : r));
    setDirty(true); setError(""); setMessage("");
  }
  async function save() {
    if (locked.current) return false;
    const errors = rotationErrors(rows);
    if (errors.length) { setError(errors.join(" · ")); return false; }
    locked.current = true; setSaving(true); setError("");
    try {
      const existing = history.find(d => d.rotation_date === date);
      const payload = { rotation_date: date, academic_year: year, entries: rows as unknown as Json };
      const result = existing
        ? await supabase.from("merged_class_rotations").update(payload).eq("id", existing.id).eq("updated_at", existing.updated_at).select().maybeSingle()
        : await supabase.from("merged_class_rotations").insert(payload).select().single();
      if (result.error) throw new Error(result.error.message);
      if (!result.data) throw new Error("تم تعديل الجدول من جهاز آخر؛ أعد فتح الصفحة قبل الحفظ.");
      const saved: RotationDay = { ...result.data, entries: result.data.entries as unknown as RotationEntry[] };
      setHistory(current => [saved, ...current.filter(d => d.id !== saved.id)]);
      setDirty(false); setMessage("تم حفظ جدول اليوم تلقائيًا في سجل المداورة");
      return true;
    } catch (err) { setError(err instanceof Error ? err.message : "تعذر حفظ الجدول؛ حاول مرة أخرى."); return false; }
    finally { locked.current = false; setSaving(false); }
  }
  useEffect(() => {
    if (!dirty || saving || error || rotationErrors(rows).length || !rows.some(r => r.teacher_id)) return;
    const timer = setTimeout(() => { void save(); }, 1500);
    return () => clearTimeout(timer);
  }, [rows, dirty, saving, error, date, year]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  async function openDay(next: string) {
    if (!next || next === date || locked.current) return;
    if (dirty && !(await save())) return;
    const existing = history.find(d => d.rotation_date === next);
    setDate(next); setYear(existing?.academic_year ?? year);
    const entries = existing?.entries ?? [];
    const nextRows = entries.length ? resizeRotation(entries, Math.max(...entries.map(e => e.period))) : resizeRotation([], rows.length);
    setRows(nextRows); setPeriodCount(String(nextRows.length));
    setDirty(false); setError(""); setMessage("");
  }

  return <section dir="rtl" className="space-y-6">
    <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
      <div className="flex items-center gap-3"><div className="ds-glyph"><ArrowDownUp className="h-6 w-6" /></div><h2 className="font-display text-2xl">مداورة الفصول المدموجة</h2></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={saving} onClick={() => { setRows(suggestRotation(rows, data.teachers, history, date, year)); setDirty(true); setError(""); }}><Sparkles />اقتراح المستضيفين</Button>
        <Button disabled={saving} onClick={() => void save()}>{saving ? <Loader2 className="animate-spin" /> : <Save />}حفظ</Button>
        <Button variant="outline" onClick={printPage}><Printer />طباعة</Button>
      </div>
    </div>
    <div className="no-print flex flex-wrap items-end gap-4">
      <label className="space-y-2 text-sm font-bold">تاريخ الجدول<Input aria-label="تاريخ المداورة" type="date" value={date} disabled={saving} onChange={e => void openDay(e.target.value)} className="w-44" /></label>
      <label className="space-y-2 text-sm font-bold">العام الدراسي<Input aria-label="العام الدراسي" value={year} disabled={saving} onChange={e => { setYear(e.target.value); setDirty(true); setError(""); }} className="w-28" /></label>
      <span className="mb-2 text-sm text-muted-foreground">{saving ? "جارٍ الحفظ…" : dirty ? "تعديلات غير محفوظة" : message || (history.some(d => d.rotation_date === date) ? "جدول محفوظ" : "جدول يوم جديد")}</span>
    </div>
    <div className="no-print space-y-4 border-y border-border py-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-2 text-sm font-bold">عدد حصص الجدول<Input type="number" min={1} step={1} aria-label="عدد حصص الجدول" value={periodCount} disabled={saving} onChange={e => setPeriodCount(e.target.value)} className="w-28" /></label>
        <Button variant="outline" disabled={saving} onClick={() => {
          const count = Number(periodCount);
          if (!Number.isSafeInteger(count) || count < 1) { setError("أدخل عدد حصص صحيحًا أكبر من صفر."); return; }
          if (count < rows.length && rows.slice(count).some(r => r.classes.length || r.teacher_id) && !window.confirm("تقليل عدد الحصص سيزيل اختيارات الحصص الأخيرة من جدول هذا اليوم. هل تريد المتابعة؟")) return;
          setRows(resizeRotation(rows, count)); setDirty(true); setError(""); setMessage("");
        }}>إنشاء الجدول</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{ROTATION_GRADES.map((grade, i) => <label key={grade} className="space-y-2 text-sm font-bold">{grade} · عدد الفصول<Input aria-label={`عدد فصول ${grade}`} type="number" min={1} step={1} value={sectionCounts[i]} disabled={saving} onChange={e => {
        const count = Number(e.target.value);
        if (Number.isSafeInteger(count) && count >= 1) setSectionCounts(current => current.map((n, index) => index === i ? count : n));
      }} /></label>)}</div>
    </div>
    {error && <p role="alert" className="no-print rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {repeated && <p role="alert" className="no-print rounded-md border border-gold/50 bg-gold/10 p-3 text-sm text-foreground">تنبيه: مستضيف الحصة الأولى هو نفسه في آخر يوم مداورة سابق ({previous?.rotation_date}). يمكنك تغيير المعلم أو المتابعة والحفظ.</p>}
    <div className="merged-rotation-print">
      <div className="hidden print-only"><PrintHeader title="مداورة الفصول المدموجة" /><p className="mb-4 text-center font-bold">تاريخ الجدول: {date} · العام الدراسي: {year}هـ</p></div>
      <div className="no-print space-y-3">
        {rows.map(row => {
          const ranked = rankRotationTeachers(data.teachers, history, date, year, row.period, rows);
          const recommendation = ranked.find(t => t.today < 2 && !t.repeatedFirst);
          return <div key={row.period} className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-[5rem_1fr_1fr]">
            <div className="flex items-center gap-2 font-bold text-primary sm:flex-col sm:justify-center"><span className="text-xs text-muted-foreground">الحصة</span><span className="text-xl">{ar(row.period)}</span></div>
            <div className="min-w-0 space-y-2"><Popover><PopoverTrigger asChild><Button variant="outline" disabled={saving} className="w-full justify-between"><span>الفصل أو الفصول المدموجة{row.classes.length ? ` (${ar(row.classes.length)})` : ""}</span><ChevronDown /></Button></PopoverTrigger><PopoverContent align="start" className="max-h-80 w-72 overflow-auto" dir="rtl"><div className="space-y-3">{classGroups.map(group => <div key={group.grade}><h4 className="mb-1 border-b border-border pb-1 font-bold text-primary">{group.grade}</h4><div className="grid grid-cols-2 gap-1">{group.classes.map(c => <Button key={c} variant={row.classes.includes(c) ? "secondary" : "ghost"} className="w-full justify-between" onClick={() => change(row.period, { classes: row.classes.includes(c) ? row.classes.filter(x => x !== c) : [...row.classes, c] })}><span>{c}</span>{row.classes.includes(c) && <Check />}</Button>)}</div></div>)}</div></PopoverContent></Popover><div className="flex flex-wrap gap-1">{row.classes.map(c => <span key={c} className="inline-flex items-center gap-1 rounded border border-border bg-muted px-2 py-1 text-xs">{c}<Button variant="ghost" size="icon" disabled={saving} className="h-5 w-5" aria-label={`إزالة ${c} من الحصة ${row.period}`} onClick={() => change(row.period, { classes: row.classes.filter(x => x !== c) })}><X className="h-3 w-3" /></Button></span>)}</div></div>
            <div className="min-w-0 space-y-2"><Select dir="rtl" value={row.teacher_id || "none"} disabled={saving} onValueChange={value => change(row.period, { teacher_id: value === "none" ? "" : value, teacher_name: data.teachers.find(t => t.id === value)?.full_name ?? "" })}><SelectTrigger aria-label={`المعلم المستضيف للحصة ${row.period}`}><SelectValue placeholder="المعلم المستضيف" /></SelectTrigger><SelectContent><SelectItem value="none">دون مستضيف</SelectItem>{ranked.map(t => <SelectItem key={t.id} value={t.id} disabled={t.today >= 2}>{t.full_name} · سابقًا {ar(t.total)} · الحصة نفسها {ar(t.samePeriod)}{t.today >= 2 ? " · بلغ حصتين اليوم" : ""}</SelectItem>)}</SelectContent></Select>{recommendation && <p className="text-xs text-muted-foreground">الأقل تكليفًا: <span className="font-bold text-primary">{recommendation.full_name}</span> · {ar(recommendation.total)} سابقًا · {ar(recommendation.samePeriod)} في الحصة نفسها</p>}</div>
          </div>;
        })}
      </div>
      <table className="hidden w-full border-collapse text-sm print:table"><thead><tr>{["الحصة", "الفصول المدموجة", "المعلم المستضيف", "التوقيع"].map(h => <th key={h} className="border border-border p-3 text-right">{h}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={r.period}><td className="border border-border p-3 font-bold">{ar(r.period)}</td><td className="border border-border p-3">{r.classes.join("، ") || "—"}</td><td className="border border-border p-3">{r.teacher_name || "—"}</td><td className="border border-border p-3" /></tr>)}</tbody></table>
    </div>
    <div className="no-print grid gap-6 border-t border-border pt-6 lg:grid-cols-2">
      <div><h3 className="mb-3 flex items-center gap-2 font-display text-lg"><History className="h-5 w-5 text-primary" />سجل المداورة السابقة</h3>{!past.length ? <p className="text-sm text-muted-foreground">لا توجد مداورة سابقة لهذا العام.</p> : <div className="max-h-80 space-y-3 overflow-auto">{past.sort((a,b) => b.rotation_date.localeCompare(a.rotation_date)).map(d => <div key={d.id} className="rounded-lg border border-border p-3"><Button variant="link" className="h-auto p-0" disabled={saving} onClick={() => void openDay(d.rotation_date)}>{d.rotation_date}</Button><div className="mt-2 space-y-1 text-sm">{d.entries.map(e => <p key={e.period}><b>الحصة {ar(e.period)}</b> · {e.classes.join("، ")} · {e.teacher_name}</p>)}</div></div>)}</div>}</div>
      <div><h3 className="mb-3 font-display text-lg">ميزان المداورة</h3><div className="max-h-80 overflow-auto"><table className="w-full text-sm"><thead className="bg-muted"><tr><th className="p-2 text-right">المعلم</th><th className="p-2">سابقًا</th><th className="p-2">اليوم</th></tr></thead><tbody>{totals.map(t => <tr key={t.id} className="border-b border-border"><td className="p-2">{t.full_name}</td><td className="p-2 text-center">{ar(t.total)}</td><td className="p-2 text-center font-bold text-primary">{ar(rows.filter(r => r.teacher_id === t.id).length)}</td></tr>)}</tbody></table></div></div>
    </div>
  </section>;
}