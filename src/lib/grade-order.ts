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

const compareLabelText = (a: unknown, b: unknown) => toLatin(String(a ?? "")).localeCompare(toLatin(String(b ?? "")), "ar", { numeric: true });

/** ترتيب عرضي موحد للصفوف والفصول؛ لا يغير أسماء السجلات المحفوظة. */
export function compareGradeLabels(a: unknown, b: unknown): number {
  return gradeRank(a) - gradeRank(b) || compareLabelText(a, b);
}

export function byGrade<T>(get: (x: T) => unknown, tie?: (x: T) => unknown) {
  return (a: T, b: T) =>
    gradeRank(get(a)) - gradeRank(get(b)) ||
    (tie ? compareLabelText(tie(a), tie(b)) : 0);
}

const normWs = (s: string) => s.replace(/\s+/g, " ").trim();
const SHORT_GRADES: Record<number, string> = { 1: "أول", 2: "ثاني", 3: "ثالث", 4: "رابع", 5: "خامس", 6: "سادس" };
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export const toArabicDigits = (v: number | string) => String(v).replace(/\d/g, (d) => AR_DIGITS[Number(d)] ?? d);

export function shortGradeName(v: unknown): string {
  const rank = gradeRank(v);
  return SHORT_GRADES[rank] ?? baseGrade(v);
}

/** توحيد اسم الفصل بالصيغة المعتمدة: «أول ١»، «خامس ٤»، «خامس الكل». */
export function unifiedClassName(grade: unknown, section?: unknown): string {
  const gText = normWs(String(grade ?? ""));
  const sText = normWs(String(section ?? ""));
  const combined = sText ? `${gText} / ${sText}` : gText;
  const rank = gradeRank(combined);
  const short = SHORT_GRADES[rank];
  if (!short) return gText;
  if (/(^|\s|\/)الكل(\s|$)/.test(combined)) return `${short} الكل`;
  const source = sText || gText;
  const latin = toLatin(source).replace(/[أإآ]/g, "ا").trim();
  const part = /[\/\-]/.test(latin) ? latin.split(/[\/\-]/).at(-1)!.trim() : latin.split(/\s+/).at(-1) ?? "";
  const letters: Record<string, string> = { ا: "1", ب: "2", ج: "3", د: "4", ه: "5", هـ: "5", و: "6" };
  const code = letters[part] ?? part.replace(/^الفصل\s*/, "");
  if (/^[1-9]\d*$/.test(code)) return `${short} ${toArabicDigits(code)}`;
  return short;
}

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
    if (t === g) continue;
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
  if (isAll) return items.length ? `${base} / ${items.join("، ")}` : gradeDisplay(g);
  if (!base) return items.join("، ");
  if (items.length === 1 && items[0] === "الكل") return `${base} / الكل`;
  return items.length ? `${base} / ${items.join("، ")}` : base;
}
