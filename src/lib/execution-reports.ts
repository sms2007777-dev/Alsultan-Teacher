// أنواع «تقارير التنفيذ» الافتراضية؛ الأنواع المضافة يدويًا تُحفظ في execution_report_types
export const DEFAULT_EXEC_TYPES = [
  "تقرير تنفيذ استراتيجية تعليمية",
  "تقرير تنفيذ ورشة عمل",
  "تقرير تنفيذ دورة تدريبية",
  "تقرير تنفيذ برنامج مدرسي",
  "تقرير تنفيذ مسابقة",
  "تقرير تنفيذ مبادرة",
  "تقرير تنفيذ نشاط أو فعالية",
  "تقرير تنفيذ زيارة أو رحلة",
  "تقرير تنفيذ مشروع طلابي",
  "تقرير تنفيذ مجتمع تعلم مهني",
  "تقرير تنفيذ أعمال أخرى",
] as const;

const norm = (s: string) => s.trim().replace(/\s+/g, " ");

/** دمج الأنواع الافتراضية مع المضافة يدويًا دون تكرار، مع إبقاء الافتراضية أولًا */
export function mergeTypes(custom: string[]): string[] {
  const out: string[] = [...DEFAULT_EXEC_TYPES];
  const seen = new Set(out.map(norm));
  for (const c of custom) {
    const n = norm(c);
    if (n && !seen.has(n)) { seen.add(n); out.push(n); }
  }
  return out;
}

/** تحويل نص متعدد الأسطر إلى بنود (يحذف الترقيم والشرطات) */
export function toLines(text: string): string[] {
  return text.split(/\n+/).map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)-]|[٠-٩]+[.)-])\s*/, "").trim()).filter(Boolean);
}

/** الصياغة الذكية تملأ الحقول الفارغة فقط ولا تكتب نتائج غير مسجلة */
export function fillEmpty<T extends Record<string, string>>(cur: T, sug: Partial<T>, protectedKeys: (keyof T)[] = []): T {
  const out = { ...cur };
  for (const k of Object.keys(sug) as (keyof T)[]) {
    if (protectedKeys.includes(k)) continue;
    const v = sug[k];
    if (typeof v === "string" && v.trim() && !String(cur[k] ?? "").trim()) out[k] = v as T[keyof T];
  }
  return out;
}
