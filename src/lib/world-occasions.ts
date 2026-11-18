export type WorldOccasion = { id: string; title: string; month: number; day: number; category: "تعليم" | "صحة" | "مجتمع" | "بيئة"; scope?: "عالمية" | "وطنية" | "محلية سعودية"; source: string };
const source = "https://www.un.org/ar/observances/list-days-weeks";
export const WORLD_OCCASIONS: WorldOccasion[] = [
  ["braille", "اليوم العالمي للغة بريل", 1, 4, "تعليم"],
  ["education", "اليوم الدولي للتعليم", 1, 24, "تعليم"],
  ["women-science", "اليوم الدولي للمرأة والفتاة في ميدان العلوم", 2, 11, "تعليم"],
  ["mother-language", "اليوم الدولي للغة الأم", 2, 21, "تعليم"],
  ["wildlife", "اليوم العالمي للأحياء البرية", 3, 3, "بيئة"],
  ["happiness", "اليوم الدولي للسعادة", 3, 20, "مجتمع"],
  ["down-syndrome", "اليوم العالمي لمتلازمة داون", 3, 21, "صحة"],
  ["water", "اليوم العالمي للمياه", 3, 22, "بيئة"],
  ["autism", "اليوم العالمي للتوعية بالتوحد", 4, 2, "صحة"],
  ["health", "يوم الصحة العالمي", 4, 7, "صحة"],
  ["earth", "اليوم الدولي لأمنا الأرض", 4, 22, "بيئة"],
  ["books", "اليوم العالمي للكتاب وحقوق المؤلف", 4, 23, "تعليم"],
  ["families", "اليوم الدولي للأسر", 5, 15, "مجتمع"],
  ["tobacco", "اليوم العالمي للامتناع عن التدخين", 5, 31, "صحة"],
  ["environment", "يوم البيئة العالمي", 6, 5, "بيئة"],
  ["youth-skills", "اليوم العالمي لمهارات الشباب", 7, 15, "تعليم"],
  ["youth", "اليوم الدولي للشباب", 8, 12, "مجتمع"],
  ["literacy", "اليوم الدولي لمحو الأمية", 9, 8, "تعليم"],
  ["peace", "اليوم الدولي للسلام", 9, 21, "مجتمع"],
  ["teachers", "اليوم العالمي للمعلمين", 10, 5, "تعليم"],
  ["mental-health", "اليوم العالمي للصحة النفسية", 10, 10, "صحة"],
  ["tolerance", "اليوم الدولي للتسامح", 11, 16, "مجتمع"],
  ["children", "اليوم العالمي للطفل", 11, 20, "مجتمع"],
  ["disability", "اليوم الدولي للأشخاص ذوي الإعاقة", 12, 3, "مجتمع"],
  ["volunteer", "اليوم الدولي للمتطوعين", 12, 5, "مجتمع"],
  ["arabic", "اليوم العالمي للغة العربية", 12, 18, "تعليم"],
].map(([id, title, month, day, category]) => ({ id: String(id), title: String(title), month: Number(month), day: Number(day), category: category as WorldOccasion["category"], scope: "عالمية", source }));

export const SAUDI_OCCASIONS: WorldOccasion[] = [
  { id: "saudi-founding", title: "يوم التأسيس السعودي", month: 2, day: 22, category: "مجتمع", scope: "وطنية", source: "https://www.spa.gov.sa/ar/w1683945" },
  { id: "saudi-flag", title: "يوم العلم السعودي", month: 3, day: 11, category: "مجتمع", scope: "وطنية", source: "https://www.spa.gov.sa/N2533029" },
  { id: "saudi-national", title: "اليوم الوطني السعودي", month: 9, day: 23, category: "مجتمع", scope: "وطنية", source: "https://www.spa.gov.sa/ar/w2673111" },
  { id: "saudi-social-responsibility", title: "يوم المسؤولية الاجتماعية السعودي", month: 3, day: 23, category: "مجتمع", scope: "محلية سعودية", source: "https://www.spa.gov.sa/en/N2286983" },
  { id: "saudi-green", title: "يوم مبادرة السعودية الخضراء", month: 3, day: 27, category: "بيئة", scope: "محلية سعودية", source: "https://www.spa.gov.sa/N2074425" },
];
export const ALL_OCCASIONS = [...WORLD_OCCASIONS, ...SAUDI_OCCASIONS];

export function riyadhDay(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function upcomingOccasions(today: string, events = ALL_OCCASIONS) {
  const start = Date.parse(`${today}T00:00:00Z`);
  const year = Number(today.slice(0, 4));
  return events.map((event) => {
    let date = Date.UTC(year, event.month - 1, event.day);
    if (date < start) date = Date.UTC(year + 1, event.month - 1, event.day);
    return { ...event, date: new Date(date).toISOString().slice(0, 10), days: Math.round((date - start) / 86400000) };
  }).sort((a, b) => a.days - b.days || a.title.localeCompare(b.title, "ar"));
}
export function occasionAlerts(today: string, events = ALL_OCCASIONS) {
  return upcomingOccasions(today, events).filter((e) => e.days === 7 || e.days === 0);
}