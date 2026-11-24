import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { ar, dayName, hijri, type Rec } from "@/lib/accountability";
import { generateStatementBody } from "@/lib/accountability-ai.functions";

const input = "mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
export function StatementFields({ record, onChange }: { record: Rec; onChange: (r: Rec) => void }) {
  const set = (key: string, value: string) => onChange({ ...record, values: { ...record.values, [key]: value } });
  const [idea, setIdea] = useState(""); const [busy, setBusy] = useState(false);
  const gen = useServerFn(generateStatementBody);
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium">اسم المعلم<input className={input} readOnly value={record.person_name} /></label>
      <label className="text-sm font-medium">رقم الهوية<input className={input} readOnly value={ar(record.national_id)} /></label>
      <label className="text-sm font-medium">اليوم<input aria-label="اليوم" className={input} readOnly value={dayName(record.record_date)} /></label>
      <label className="text-sm font-medium">التاريخ<input aria-label="التاريخ" type="date" className={input} value={record.record_date} onChange={e => { if (e.target.value) onChange({ ...record, record_date: e.target.value }); }} /><span className="text-xs text-primary">{hijri(record.record_date)}</span></label>
    </div>
    <p className="font-semibold">السلام عليكم ورحمة الله وبركاته.</p>
    <div className="rounded-lg border border-dashed border-input p-3 space-y-2">
      <label className="block text-sm font-medium">فكرة الإفادة (للتوليد بالذكاء)<textarea aria-label="فكرة الإفادة" className={input} rows={2} maxLength={2000} placeholder="مثال: تأخر المعلم عن الحصة الثالثة ٢٠ دقيقة" value={idea} onChange={e => setIdea(e.target.value)} /></label>
      <Button type="button" size="sm" variant="outline" disabled={busy || !idea.trim()} onClick={async () => {
        if (record.values["statement_body"]?.trim() && !confirm("سيُستبدل مضمون الإفادة الحالي بالنص المولد. متابعة؟")) return;
        setBusy(true);
        try { const r = await gen({ data: { idea: idea.trim(), teacher: record.person_name } }); set("statement_body", r.text); toast.success("تم توليد المضمون — راجعه قبل الحفظ"); }
        catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر التوليد"); }
        finally { setBusy(false); }
      }}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />}توليد المضمون بالذكاء</Button>
    </div>
    <label className="block text-sm font-medium">مضمون الإفادة<textarea aria-label="مضمون الإفادة" className={input} rows={6} maxLength={12000} value={record.values["statement_body"] ?? ""} onChange={e => set("statement_body", e.target.value)} /></label>
    <label className="block text-sm font-medium">رأي مدير المدرسة<textarea aria-label="رأي مدير المدرسة" className={input} rows={3} maxLength={4000} value={record.values["principal_opinion"] ?? ""} onChange={e => set("principal_opinion", e.target.value)} /></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium">اسم مدير المدرسة<input className={input} value={record.values["principal_name"] ?? ""} onChange={e => set("principal_name", e.target.value)} /></label>
      <label className="text-sm font-medium">تاريخ رأي المدير<input type="date" className={input} value={record.values["principal_date"] ?? ""} onChange={e => set("principal_date", e.target.value)} /><span className="text-xs text-muted-foreground">{hijri(record.values["principal_date"])}</span></label>
    </div>
  </div>;
}

// Wrap using the actual Arabic font before pagination, never crop saved text.
export function linesFor(text: string, font: string): string[] {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("تعذّر تجهيز الورقة");
  ctx.font = `18px ${font}`;
  return text.split("\n").flatMap(paragraph => {
    const lines: string[] = []; let line = "";
    for (const word of paragraph.split(/\s+/)) {
      if (ctx.measureText(word).width > 670) {
        if (line) { lines.push(line); line = ""; }
        let fragment = "";
        for (const char of word) { if (ctx.measureText(fragment + char).width > 670) { lines.push(fragment); fragment = ""; } fragment += char; }
        line = fragment; continue;
      }
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > 670 && line) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line); return lines;
  });
}

export async function renderStatement(record: Rec) {
  await document.fonts.ready;
  const font = getComputedStyle(document.body).fontFamily;
  const lines = linesFor(record.values["statement_body"] ?? "", font);
  const opinions = linesFor(record.values["principal_opinion"] ?? "", font);
  const content = [...lines.map(text => ({ text, opinion: false })), ...opinions.map(text => ({ text, opinion: true }))];
  const chunks = Array.from({ length: Math.max(1, Math.ceil(content.length / 9)) }, (_, i) => content.slice(i * 9, (i + 1) * 9));
  const host = document.createElement("div"); host.className = "statement-capture";
  document.body.append(host); const root = createRoot(host);
  try {
    flushSync(() => root.render(<>{chunks.map((chunk, i) => <article className="statement-sheet" key={i} dir="rtl">
      <PrintHeader title={i ? "إفادة — تابع" : "إفادة"} />
      <div className="statement-meta"><span>اسم المعلم: <b>{record.person_name}</b></span><span>رقم الهوية: <b>{ar(record.national_id)}</b></span><span>اليوم: {dayName(record.record_date)}</span><span>التاريخ: {hijri(record.record_date)}</span></div>
      <p className="statement-greeting">السلام عليكم ورحمة الله وبركاته.</p>
      <h3>مضمون الإفادة</h3>
      <div className="statement-body">{chunk.filter(l => !l.opinion).map((l, n) => <div key={n}>{l.text || "\u00a0"}</div>)}</div>
      {i === chunks.length - 1 && <>
        <section className="statement-response"><h3>رد المعلم</h3><div className="statement-writing" /><div className="statement-sign"><span>اسم المعلم: {record.person_name}</span><span>التوقيع: ……………</span><span>تاريخ الرد: …………… هـ</span></div></section>
      </>}
      {(chunk.some(l => l.opinion && l.text) || i === chunks.length - 1) && <section className="statement-director"><h3>رأي مدير المدرسة</h3><div className="statement-body">{chunk.filter(l => l.opinion).map((l, n) => <div key={n}>{l.text || "\u00a0"}</div>)}</div>{i === chunks.length - 1 && <><div className="statement-writing short" /><div className="statement-sign"><span>الاسم: {record.values["principal_name"] || "……………"}</span><span>التوقيع: ……………</span><span>التاريخ: {hijri(record.values["principal_date"]) || "…………… هـ"}</span></div></>}</section>}
      <footer>منصة السلطان المدرسية · {ar(i + 1)} / {ar(chunks.length)}</footer>
    </article>)}</>));
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await Promise.all(Array.from(host.querySelectorAll("img")).map(img => img.decode()));
    const { toJpeg } = await import("html-to-image");
    const images: string[] = [];
    for (const page of Array.from(host.querySelectorAll<HTMLElement>(".statement-sheet"))) {
      images.push(await toJpeg(page, { pixelRatio: 2, quality: 0.96, width: 794, height: 1123 }));
    }
    return { images, pages: images.map(() => ({ w: 794, h: 1123 })) };
  } finally { root.unmount(); host.remove(); }
}