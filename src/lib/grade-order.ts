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
