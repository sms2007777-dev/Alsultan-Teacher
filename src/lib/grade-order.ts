// ترتيب الصفوف/الفصول من الأول حتى السادس دائمًا
const WORDS: [RegExp, number][] = [
  [/الأول|اول|أول/, 1], [/الثاني|ثاني/, 2], [/الثالث|ثالث/, 3],
  [/الرابع|رابع/, 4], [/الخامس|خامس/, 5], [/السادس|سادس/, 6],
];
const toLatin = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

export function gradeRank(v: unknown): number {
  const s = toLatin(String(v ?? ""));
  for (const [re, n] of WORDS) if (re.test(s)) return n;
  const m = s.match(/\d+/);
  return m ? Number(m[0]) : 99;
}

export function byGrade<T>(get: (x: T) => unknown, tie?: (x: T) => unknown) {
  return (a: T, b: T) =>
    gradeRank(get(a)) - gradeRank(get(b)) ||
    (tie ? toLatin(String(tie(a) ?? "")).localeCompare(toLatin(String(tie(b) ?? "")), "ar", { numeric: true }) : 0);
}

const normWs = (s: string) => s.replace(/\s+/g, " ").trim();

/** اسم الصف دون كلمة «الكل» في نهايته: «الرابع ابتدائي الكل» تصبح «الرابع ابتدائي». */
export const baseGrade = (g: unknown) => normWs(String(g ?? "")).replace(/\s*الكل$/u, "").trim();

const ALL_RE = /(^|\s)الكل$/u;

/** عرض الصف وحده دون تكرار: «الرابع ابتدائي الكل» تصبح «الرابع ابتدائي / الكل». */
export function gradeDisplay(g: unknown): string {
  const s = normWs(String(g ?? ""));
  if (!s) return "";
  return ALL_RE.test(s) ? `${baseGrade(s)} / الكل` : s;
}

/** قائمة الفصول بعد إزالة التكرار مع الصف: تحذف بند «الكل» إذا كان الصف «… الكل»، وتختصر «الصف / 2» إلى «2». */
export function cleanSections(grade: unknown, section: unknown): string[] {
  const g = normWs(String(grade ?? ""));
  const isAll = ALL_RE.test(g);
  const base = baseGrade(g);
  const out: string[] = [];
  for (const raw of String(section ?? "").split("،")) {
    let t = normWs(raw);
    if (!t) continue;
    if (isAll && (t === base || t === "الكل" || t === `${base} / الكل`)) continue;
    if (base && t.startsWith(`${base} / `)) t = t.slice(base.length + 3) || t;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/** عرض «الصف / الفصل» دون تكرار: «الرابع ابتدائي الكل» + «الكل، الرابع ابتدائي / 2» تصبح «الرابع ابتدائي / 2». */
export function gradeSectionLabel(grade: unknown, section?: unknown): string {
  const g = normWs(String(grade ?? ""));
  const isAll = ALL_RE.test(g);
  const base = baseGrade(g);
  const items = cleanSections(g, section);
  if (isAll) return items.length ? `${base} / ${items.join("، ")}` : `${base} / الكل`;
  if (!base) return items.join("، ");
  if (items.length === 1 && items[0] === "الكل") return `${base} / الكل`;
  return items.length ? `${base} / ${items.join("، ")}` : base;
}
