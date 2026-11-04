import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight, FolderOpen } from "lucide-react";
import { gradeRank } from "@/lib/grade-order";

const ORD = ["", "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
const ar = (n: number) => n.toLocaleString("ar-SA");

/** يجمع العناصر في أيقونات حسب الصف (الأول ← السادس)؛ عند البحث تظهر النتائج مباشرة. */
export function GradeFolders<T>({ items, grade, prefix, count, searching, render }: {
  items: T[]; grade: (x: T) => unknown; prefix: string; count?: (x: T) => number; searching?: boolean;
  render: (list: T[]) => ReactNode;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const groups = useMemo(() => {
    const m = new Map<number, T[]>();
    for (const x of items) { const r = gradeRank(grade(x)); const k = r >= 1 && r <= 6 ? r : 99; m.set(k, [...(m.get(k) ?? []), x]); }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [items, grade]);
  if (searching) return <>{render(items)}</>;
  const cur = open != null ? groups.find((g) => g[0] === open) : null;
  const label = (k: number) => (k === 99 ? `${prefix} صفوف أخرى` : `${prefix} الصف ${ORD[k]}`);
  if (cur) return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 rounded-xl border border-gold/50 bg-gold/10 px-4 py-2">
        <b className="text-primary">📂 {label(cur[0])}</b>
        <button onClick={() => setOpen(null)} className="inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline"><ArrowRight className="h-4 w-4" /> كل الصفوف</button>
      </div>
      {render(cur[1])}
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {groups.map(([k, list]) => (
        <button key={k} onClick={() => setOpen(k)} className="group flex flex-col items-center gap-2 rounded-2xl border border-border bg-card p-5 text-center transition hover:-translate-y-0.5 hover:border-gold hover:shadow-lg">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-gold transition group-hover:scale-105"><FolderOpen className="h-7 w-7" /></span>
          <b className="text-primary">{label(k)}</b>
          <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs font-bold text-primary">{ar(count ? list.reduce((n, x) => n + count(x), 0) : list.length)}</span>
        </button>
      ))}
    </div>
  );
}
