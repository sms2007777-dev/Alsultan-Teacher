import { useMemo, useState } from "react";
import { ArrowRight, Printer } from "lucide-react";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar, normName } from "@/lib/schedule-utils";
import { gradeRank } from "@/lib/grade-order";

type Row = { id?: string; subject: string; grade: string; section: string; exam_type: string; max_score: number; thresholds: any; students: { name: string; score: number | null }[]; wizard?: any; created_at?: string };
type Hit = { subject: string; score: number; max: number; near: boolean };

export const baseGrade = (g: string) => (g || "").replace(/\s*(الكل|\/\s*[\d٠-٩]+)\s*$/u, "").trim();

/** Collect each student's per-subject results from saved analyses of one grade. */
export function collectStrugglers(rows: Row[], withNear: boolean, nearPct = 10) {
  const latest = new Map<string, Row>();
  for (const r of rows) { const k = (r.subject || "—").trim(); const o = latest.get(k); if (!o || (r.created_at ?? "") > (o.created_at ?? "")) latest.set(k, r); }
  const map = new Map<string, { name: string; cls: string; hits: Hit[] }>();
  for (const r of latest.values()) {
    const w = r.wizard;
    const max = Number(w?.set?.max ?? r.max_score) || 100;
    const pass = Number(w?.set?.pass ?? Math.round(((r.thresholds?.struggling ?? 50) / 100) * max));
    const near = pass + (nearPct / 100) * max;
    const list: { n: string; s: number | null; c: string }[] = w?.classes
      ? w.classes.slice(0, w.set?.count ?? w.classes.length).flatMap((c: any) => c.st.map((s: any) => ({ n: s.n, s: w.set?.mode === "compare" ? s.b : s.a, c: c.name })))
      : r.students.map((s) => ({ n: s.name, s: s.score, c: r.section }));
    for (const s of list) {
      if (!s.n?.trim() || typeof s.s !== "number") continue;
      const isFail = s.s < pass, isNear = !isFail && s.s < near;
      if (!isFail && !(withNear && isNear)) continue;
      const k = normName(s.n);
      const e = map.get(k) ?? { name: s.n.trim(), cls: s.c || "", hits: [] };
      if (!e.cls && s.c) e.cls = s.c;
      e.hits.push({ subject: r.subject || "—", score: s.s, max, near: isNear });
      map.set(k, e);
    }
  }
  return [...map.values()].sort((a, b) => b.hits.length - a.hits.length || a.cls.localeCompare(b.cls, "ar", { numeric: true }) || a.name.localeCompare(b.name, "ar"));
}

export function StrugglersReport({ list, onBack, onStudentReport }: { list: Row[]; onBack: () => void; onStudentReport?: () => void }) {
  const grades = useMemo(() => [...new Set(list.map((r) => baseGrade(r.grade)).filter(Boolean))].sort((a, b) => gradeRank(a) - gradeRank(b)), [list]);
  const [grade, setGrade] = useState(grades[0] ?? "");
  const types = useMemo(() => [...new Set(list.filter((r) => baseGrade(r.grade) === grade).map((r) => r.exam_type).filter(Boolean))], [list, grade]);
  const [type, setType] = useState("");
  const [withNear, setWithNear] = useState(false);
  const rows = useMemo(() => list.filter((r) => baseGrade(r.grade) === grade && (!type || r.exam_type === type)), [list, grade, type]);
  const subjects = useMemo(() => [...new Set(rows.map((r) => r.subject || "—"))], [rows]);
  const data = useMemo(() => collectStrugglers(rows, withNear), [rows, withNear]);
  const inp = "h-10 rounded-lg border border-input bg-background px-3 text-sm";

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-3">
        <button onClick={onBack} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></button>
        <h1 className="text-xl font-extrabold text-primary">الطلاب المتعثرون حسب الصف</h1>
      </div>
      <div className="no-print flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4">
        <label className="text-xs font-bold">الصف<select className={`${inp} block w-48`} value={grade} onChange={(e) => { setGrade(e.target.value); setType(""); }}>{grades.map((g) => <option key={g}>{g}</option>)}</select></label>
        <label className="text-xs font-bold">نوع الاختبار<select className={`${inp} block w-44`} value={type} onChange={(e) => setType(e.target.value)}><option value="">الكل (الأحدث لكل مادة)</option>{types.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={withNear} onChange={(e) => setWithNear(e.target.checked)} /> إضافة القريبين من النجاح (يحتاجون دعمًا)</label>
        {onStudentReport && <button onClick={onStudentReport} className="ms-auto inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-bold text-primary">تقرير الطالب المتعثر</button>}
        <button onClick={() => printPage()} className="ms-auto inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground"><Printer className="h-4 w-4" /> طباعة</button>
      </div>
      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="print-only"><PrintHeader /></div>
        <h2 className="mb-1 text-center text-lg font-extrabold text-primary">كشف الطلاب المتعثرين — {grade || "—"}{type ? ` — ${type}` : ""}</h2>
        <p className="mb-3 text-center text-xs text-muted-foreground">المواد المحللة ({ar(subjects.length)}): {subjects.join("، ") || "—"} · عدد الطلاب {ar(data.length)}</p>
        {!data.length ? <p className="py-6 text-center text-sm text-muted-foreground">لا يوجد طلاب متعثرون في التحليلات المحفوظة لهذا الصف.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead><tr className="bg-primary text-primary-foreground">{["م", "اسم الطالب", "الفصل", "عدد المواد", "المواد والدرجات"].map((h) => <th key={h} className="border border-border p-2">{h}</th>)}</tr></thead>
              <tbody>{data.map((s, i) => (
                <tr key={i} className="align-top">
                  <td className="border border-border p-2 text-center">{ar(i + 1)}</td>
                  <td className="border border-border p-2 font-bold">{s.name}</td>
                  <td className="border border-border p-2 text-center">{s.cls || "—"}</td>
                  <td className="border border-border p-2 text-center font-bold text-destructive">{ar(s.hits.length)}</td>
                  <td className="border border-border p-1">
                    <table className="w-full text-xs"><tbody>{s.hits.map((h, j) => (
                      <tr key={j}><td className="p-1">{h.subject}</td><td className="w-20 p-1 text-center">{ar(h.score)} / {ar(h.max)}</td><td className={`w-24 p-1 text-center font-bold ${h.near ? "text-gold" : "text-destructive"}`}>{h.near ? "يحتاج دعمًا" : "متعثر"}</td></tr>
                    ))}</tbody></table>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <div className="mt-8 hidden grid-cols-2 text-center text-sm font-bold print:grid"><span>وكيل الشؤون التعليمية</span><span>مدير المدرسة</span></div>
      </section>
    </div>
  );
}
