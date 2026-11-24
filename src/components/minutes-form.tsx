import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { linesFor } from "@/components/statement-form";
import { ar, dayName, hijri, type Rec } from "@/lib/accountability";
import { generateMinutesDecisions } from "@/lib/accountability-ai.functions";

type Attendee = { name: string; role: string };
export function minutesAttendees(r: Rec): Attendee[] {
  try { const data: unknown = JSON.parse(r.values["minutes_attendees"] || "[]"); return Array.isArray(data) ? data.filter((x): x is Attendee => typeof x?.name === "string" && typeof x?.role === "string") : []; } catch { return []; }
}
const inp = "mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const sections = [["minutes_facts", "وقائع المحضر"], ["minutes_statements", "الإفادات والأقوال"], ["minutes_decisions", "التوصيات والقرارات"]] as const;
export function MinutesFields({ record, onChange }: { record: Rec; onChange: (r: Rec) => void }) {
  const set = (key: string, value: string) => onChange({ ...record, values: { ...record.values, [key]: value } });
  const [busy, setBusy] = useState(false);
  const gen = useServerFn(generateMinutesDecisions);
  const attendees = minutesAttendees(record);
  const updateAttendees = (next: Attendee[]) => set("minutes_attendees", JSON.stringify(next));
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      {[['رقم المحضر', record.minutes_no ? ar(record.minutes_no) : 'يُخصص تلقائيًا عند الحفظ'], ['اليوم', dayName(record.record_date)], ['رقم هوية المعلم', ar(record.national_id)]].map(([label, value]) => <label key={label} className="text-sm font-medium">{label}<input aria-label={label} className={inp} readOnly value={value} /></label>)}
      <label className="text-sm font-medium">التاريخ<input aria-label="التاريخ" type="date" className={inp} value={record.record_date} onChange={e => { if (e.target.value) onChange({ ...record, record_date: e.target.value }); }} /><span className="text-xs text-primary">{hijri(record.record_date)}</span></label>
      <label className="text-sm font-medium">موضوع المحضر<input aria-label="موضوع المحضر" className={inp} maxLength={300} value={record.values["minutes_subject"] ?? ""} onChange={e => set("minutes_subject", e.target.value)} /></label>
      <label className="text-sm font-medium">مكان الانعقاد<input aria-label="مكان الانعقاد" className={inp} maxLength={200} value={record.values["minutes_place"] ?? ""} onChange={e => set("minutes_place", e.target.value)} /></label>
    </div>
    <div className="flex items-center justify-between"><h3 className="font-bold">الحاضرون وصفاتهم</h3><Button variant="outline" size="sm" onClick={() => updateAttendees([...attendees, { name: "", role: "" }])}><Plus />إضافة حاضر</Button></div>
    {attendees.map((a, i) => <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2" key={i}>
      <label className="text-sm">اسم الحاضر<input aria-label={`اسم الحاضر ${i + 1}`} className={inp} maxLength={100} value={a.name} onChange={e => updateAttendees(attendees.map((x, n) => n === i ? { ...x, name: e.target.value } : x))} /></label>
      <label className="text-sm">الصفة<input aria-label={`صفة الحاضر ${i + 1}`} className={inp} maxLength={100} value={a.role} onChange={e => updateAttendees(attendees.map((x, n) => n === i ? { ...x, role: e.target.value } : x))} /></label>
      <Button size="icon" variant="ghost" aria-label={`حذف الحاضر ${i + 1}`} onClick={() => updateAttendees(attendees.filter((_, n) => n !== i))}><Trash2 /></Button>
    </div>)}
    {sections.map(([key, label]) => <div key={key}>
      {key === "minutes_decisions" && <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">تُولد التوصيات من الوقائع والإفادات المكتوبة أعلاه.</span>
        <Button type="button" size="sm" variant="outline" disabled={busy || !record.values["minutes_facts"]?.trim() || !record.values["minutes_statements"]?.trim()} onClick={async () => {
          if (record.values["minutes_decisions"]?.trim() && !confirm("ستُستبدل التوصيات الحالية بالنص المولد. متابعة؟")) return;
          setBusy(true);
          try { const r = await gen({ data: { subject: record.values["minutes_subject"] ?? "", facts: record.values["minutes_facts"]!.trim(), statements: record.values["minutes_statements"]!.trim() } }); set("minutes_decisions", r.text); toast.success("تم توليد التوصيات — راجعها قبل الحفظ"); }
          catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر التوليد"); }
          finally { setBusy(false); }
        }}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />}توليد التوصيات والقرارات بالذكاء</Button>
      </div>}
      <label className="block text-sm font-medium">{label}<textarea aria-label={label} className={inp} rows={4} maxLength={12000} value={record.values[key] ?? ""} onChange={e => set(key, e.target.value)} /></label>
    </div>)}
    <label className="block text-sm font-medium">اسم مدير المدرسة<input aria-label="اسم مدير المدرسة" className={inp} maxLength={120} value={record.values["minutes_principal"] ?? ""} onChange={e => set("minutes_principal", e.target.value)} /></label>
  </div>;
}

export async function renderMinutes(r: Rec) {
  await document.fonts.ready;
  const font = getComputedStyle(document.body).fontFamily;
  type Unit = { heading?: string; text?: string; sign?: boolean };
  const units: Unit[] = [];
  const add = (heading: string, text: string) => { units.push({ heading }); units.push(...linesFor(text || "…………………………………", font).map(text => ({ text }))); };
  add("موضوع المحضر", r.values["minutes_subject"] ?? "");
  add("مكان الانعقاد", r.values["minutes_place"] ?? "");
  add("الحاضرون وصفاتهم", minutesAttendees(r).map((a, i) => `${ar(i + 1)}. ${a.name} — ${a.role}`).join("\n"));
  sections.forEach(([key, title]) => add(title, r.values[key] ?? ""));
  units.push({ heading: "التوقيعات" });
  for (const text of [`المعلم: ${r.person_name}`, ...minutesAttendees(r).map(a => `الحاضر: ${a.name} — ${a.role}`), `مدير المدرسة: ${r.values["minutes_principal"] || "……………………"}`]) {
    units.push(...linesFor(text, font).map(text => ({ text })), { sign: true });
  }
  const chunks: Unit[][] = []; let chunk: Unit[] = []; let height = 0;
  for (const [i, unit] of units.entries()) {
    const size = unit.heading ? 40 : unit.sign ? 36 : 28;
    const reserve = unit.heading ? 28 : units[i + 1]?.sign ? 36 : 0;
    if (height + size + reserve > 730 && chunk.length) { chunks.push(chunk); chunk = []; height = 0; }
    chunk.push(unit); height += size;
  }
  if (chunk.length) chunks.push(chunk);
  const host = document.createElement("div"); host.className = "statement-capture"; document.body.append(host); const root = createRoot(host);
  try {
    flushSync(() => root.render(<>{chunks.map((items, i) => <article className="statement-sheet minutes-sheet" dir="rtl" key={i}>
      <PrintHeader title={`محضر رسمي رقم ${ar(r.minutes_no ?? "")} ${i ? "— تابع" : ""}`} />
      <div className="statement-meta"><span>المعلم: <b>{r.person_name}</b></span><span>رقم الهوية: {ar(r.national_id)}</span><span>اليوم: {dayName(r.record_date)}</span><span>التاريخ: {hijri(r.record_date)}</span></div>
      {items.map((u, n) => u.heading ? <h3 key={n}>{u.heading}</h3> : u.sign ? <div key={n} className="statement-sign"><span>التوقيع: ………………………</span></div> : <div key={n} className="statement-body">{u.text || "\u00a0"}</div>)}
      <footer>منصة السلطان المدرسية · {ar(i + 1)} / {ar(chunks.length)}</footer>
    </article>)}</>));
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await Promise.all(Array.from(host.querySelectorAll("img")).map(img => img.decode()));
    const { toJpeg } = await import("html-to-image"); const images: string[] = [];
    for (const page of Array.from(host.querySelectorAll<HTMLElement>(".statement-sheet"))) images.push(await toJpeg(page, { pixelRatio: 2, quality: 0.96, width: 794, height: 1123 }));
    return { images, pages: images.map(() => ({ w: 794, h: 1123 })) };
  } finally { root.unmount(); host.remove(); }
}