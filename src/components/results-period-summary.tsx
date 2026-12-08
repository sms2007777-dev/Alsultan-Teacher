import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { weightedResults } from "@/lib/results-periods";
import type { AnalysisLike } from "@/lib/results-progress";

const needLabel = { remedial: "خطة علاجية", support: "خطة دعم", none: "لا يحتاج خطة", pending: "بانتظار الفترات" };
export function ResultsPeriodSummary({ list }: { list: AnalysisLike[] }) {
  const [year, setYear] = useState("1448هـ");
  const [term, setTerm] = useState("الأول");
  const [compare, setCompare] = useState(false);
  const all = useMemo(() => weightedResults(list), [list]);
  const filtered = all.filter((r) => r.year === year && (compare || r.term === term));
  const grades = [...new Set(filtered.map((r) => r.grade || "—"))];
  const [page, setPage] = useState(0);
  const at = Math.min(page, Math.max(0, grades.length - 1));
  const rows = filtered.filter((r) => (r.grade || "—") === grades[at]);
  return <section className="space-y-3 border-y border-border py-4">
    <div className="flex flex-wrap items-center gap-3"><h2 className="font-bold text-primary">احتساب الفترات واحتياج الطلاب</h2>
      <label className="flex items-center gap-2 text-sm">العام الدراسي<select className="h-10 rounded-md border border-input bg-background px-2" value={year} onChange={(e) => setYear(e.target.value)}>{[...new Set(["1448هـ", ...all.map((r) => r.year)])].map((y) => <option key={y}>{y}</option>)}</select></label>
      <label className="flex items-center gap-2 text-sm">الفصل الدراسي<select disabled={compare} className="h-10 rounded-md border border-input bg-background px-2" value={term} onChange={(e) => setTerm(e.target.value)}>{["الأول", "الثاني"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <Button variant={compare ? "default" : "outline"} onClick={() => setCompare(!compare)} aria-pressed={compare}>مقارنة الفصلين</Button>
    </div>
    {grades.length > 0 && <div className="flex flex-wrap items-center gap-2"><Button size="icon" variant="outline" aria-label="الصف السابق" disabled={at === 0} onClick={() => setPage(at - 1)}><ChevronRight /></Button>
      {grades.map((g, i) => <Button key={g} size="sm" variant={i === at ? "default" : "outline"} onClick={() => setPage(i)}>{g}</Button>)}
      <Button size="icon" variant="outline" aria-label="الصف التالي" disabled={at >= grades.length - 1} onClick={() => setPage(at + 1)}><ChevronLeft /></Button>
      <span className="text-xs text-muted-foreground">صفحة {at + 1} من {grades.length}</span></div>}
    <div className="overflow-x-auto"><table className="w-full border-collapse text-sm [&_td]:border-b [&_td]:border-border [&_td]:p-2 [&_th]:p-2 [&_th]:text-start"><thead className="bg-muted"><tr><th>الطالب</th><th>المادة</th><th>الصف والشعبة</th><th>الفصل الدراسي</th><th>النتيجة المحتسبة</th><th>حد النجاح</th><th>الاحتياج</th></tr></thead><tbody>{rows.map((r) => <tr key={r.key}><td>{r.name}</td><td>{r.subject}</td><td>{r.grade} — {r.cls}</td><td>{r.term}</td><td>{r.score == null ? "—" : `${Math.round(r.score * 100) / 100} / ${r.max}`}</td><td>{Math.round(r.pass * 100) / 100}</td><td className={r.need === "remedial" ? "font-bold text-destructive" : "text-foreground"}>{needLabel[r.need]}{r.missing.length > 0 && <span className="block text-xs text-muted-foreground">{r.missing.join("، ")}</span>}</td></tr>)}</tbody></table></div>
    {!rows.length && <p className="text-center text-sm text-muted-foreground">لا توجد فترات مصنفة لهذا العام والفصل الدراسي.</p>}
  </section>;
}