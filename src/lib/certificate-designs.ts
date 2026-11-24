/** سجل تصاميم شهادات الشكر — الخمسة الأولى مستوحاة من النماذج المرجعية، والبقية إضافات. */
export type CertDesign = {
  key: string; label: string; desc: string;
  ink: string; accent: string; bg: string; frame: string; inner: string;
  frameWidth: number; style: "double" | "solid" | "dashed" | "ridge" | "groove";
  ornament: string; titleFont: string; compact?: boolean;
};

export const CERT_DESIGNS: CertDesign[] = [
  { key: "royal", label: "الشاملة الملكية", desc: "إطار مزدوج وزخرفة ذهبية", ink: "var(--royal-700)", accent: "var(--gold-700)", bg: "var(--print-paper)", frame: "var(--gold-500)", inner: "var(--gold-300)", frameWidth: 10, style: "double", ornament: "❖ ✦ ❖", titleFont: "var(--font-sans)" },
  { key: "official", label: "الرسمية الأنيقة", desc: "تصميم رسمي موحّد هادئ", ink: "#1f2937", accent: "#0f5132", bg: "#ffffff", frame: "#0f5132", inner: "#9ca3af", frameWidth: 6, style: "solid", ornament: "— ✧ —", titleFont: "var(--font-sans)" },
  { key: "open", label: "المفتوحة لأي موضوع", desc: "مساحة نص واسعة لأي مناسبة", ink: "#3b2f2f", accent: "#8b5e34", bg: "#fbf6ee", frame: "#8b5e34", inner: "#d4b483", frameWidth: 8, style: "ridge", ornament: "✿ ✿ ✿", titleFont: "var(--font-sans)" },
  { key: "short1", label: "المختصرة ١", desc: "سريعة بسطرين", ink: "#0c4a6e", accent: "#0284c7", bg: "#f8fcff", frame: "#0284c7", inner: "#bae6fd", frameWidth: 5, style: "solid", ornament: "•", titleFont: "var(--font-sans)", compact: true },
  { key: "short2", label: "المختصرة ٢", desc: "تصميم مختصر مختلف", ink: "#4a044e", accent: "#a21caf", bg: "#fffaff", frame: "#a21caf", inner: "#f5d0fe", frameWidth: 5, style: "dashed", ornament: "✦", titleFont: "var(--font-sans)", compact: true },
  { key: "emerald", label: "الزمردية", desc: "أخضر وطني وذهبي", ink: "#064e3b", accent: "#b8860b", bg: "#f7fdf9", frame: "#065f46", inner: "#b8860b", frameWidth: 10, style: "double", ornament: "۞ ✦ ۞", titleFont: "var(--font-sans)" },
  { key: "night", label: "الليلية الفاخرة", desc: "خلفية كحلية ونص ذهبي", ink: "#f5e6b8", accent: "#c6a047", bg: "#0f1d3a", frame: "#c6a047", inner: "#8a7234", frameWidth: 8, style: "double", ornament: "✧ ❖ ✧", titleFont: "var(--font-sans)" },
  { key: "burgundy", label: "العنابية", desc: "عنابي كلاسيكي", ink: "#5b0f1a", accent: "#b08d57", bg: "#fffaf5", frame: "#7f1d1d", inner: "#b08d57", frameWidth: 9, style: "groove", ornament: "❦ ❦ ❦", titleFont: "var(--font-sans)" },
  { key: "student", label: "الطلابية المبهجة", desc: "ألوان مرحة لتكريم الطلاب", ink: "#1e3a8a", accent: "#f59e0b", bg: "#fffbeb", frame: "#f59e0b", inner: "#3b82f6", frameWidth: 7, style: "dashed", ornament: "★ ★ ★", titleFont: "var(--font-sans)" },
  { key: "minimal", label: "البسيطة الحديثة", desc: "خطوط نظيفة ومساحات بيضاء", ink: "#111827", accent: "#173c78", bg: "#ffffff", frame: "#e5e7eb", inner: "#173c78", frameWidth: 3, style: "solid", ornament: "", titleFont: "var(--font-sans)" },
];

export const designOf = (k: string) => CERT_DESIGNS.find((d) => d.key === k) ?? CERT_DESIGNS[0]!;
export const fillName = (body: string, name: string) => body.split("{الاسم}").join(name);
