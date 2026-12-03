export const CONDUCT_ITEMS = [
  { id: "i1", group: "أ. الانضباط والتعامل", text: "الالتزام بوقت الدوام وتخصيصه للواجبات الوظيفية", reference: "د٥، م٧" },
  { id: "i2", group: "أ. الانضباط والتعامل", text: "تنفيذ التوجيهات بدقة وأمانة وإنجاز المعاملات في وقتها", reference: "د٥، د٦" },
  { id: "i3", group: "أ. الانضباط والتعامل", text: "الاحترام واللباقة مع الزملاء والرؤساء دون تمييز", reference: "د٦–٨، م٩–١١" },
  { id: "i4", group: "أ. الانضباط والتعامل", text: "التعامل مع الطلاب وأولياء الأمور باحترام وحيادية وسرية", reference: "د٩، م٨" },
  { id: "i5", group: "ب. حماية الطفل وبيئة العمل", text: "خلو التعامل من الإيذاء أو الإساءة أو الألفاظ المحطّة من الكرامة", reference: "د٢٦، د٢٧" },
  { id: "i6", group: "ب. حماية الطفل وبيئة العمل", text: "خلو السلوك من التحرش والإيحاءات والمزاح غير اللائق", reference: "د٢٤" },
  { id: "i7", group: "ج. المظهر والمعلومات والتواصل", text: "الزي الرسمي وبطاقة العمل", reference: "د١٦" },
  { id: "i8", group: "ج. المظهر والمعلومات والتواصل", text: "المحافظة على سرية المعلومات والوثائق", reference: "د١٣، م١٣" },
  { id: "i9", group: "ج. المظهر والمعلومات والتواصل", text: "الالتزام بضوابط الظهور الإعلامي ووسائل التواصل", reference: "د١٢، م١٣" },
  { id: "i10", group: "ج. المظهر والمعلومات والتواصل", text: "استخدام الأجهزة والإنترنت والبريد لأغراض العمل", reference: "د١٧، د١٨، م١٦–١٨" },
  { id: "i11", group: "د. المال العام والنزاهة", text: "المحافظة على العهد والممتلكات والمال العام", reference: "د٢٠، م١٤" },
  { id: "i12", group: "د. المال العام والنزاهة", text: "عدم قبول هدايا أو خدمات مؤثرة والإفصاح عند اللزوم", reference: "د٢١، م١٥" },
  { id: "i13", group: "د. المال العام والنزاهة", text: "الإفصاح عن أي تعارض مصالح", reference: "د٢٢، م١٩" },
  { id: "i14", group: "هـ. السلامة والتطوير", text: "الالتزام بتعليمات السلامة وعدم التدخين في الأماكن الممنوعة", reference: "د٢٥، د٢٦" },
  { id: "i15", group: "هـ. السلامة والتطوير", text: "المشاركة في التدريب وتطوير المهارات", reference: "د٥، م٧" },
] as const;
export type ConductScore = 1 | 2 | 3 | 4 | "na";
export type ConductMarks = Record<string, { s?: ConductScore; v: boolean; n: string }>;
export const SENSITIVE_ITEMS = ["i5", "i6", "i13"];
export const SCORE_LABELS = { 4: "٤ متميز", 3: "٣ ملتزم", 2: "٢ يحتاج توجيهاً", 1: "١ غير ملتزم", na: "لا ينطبق" };
export function conductLevel(pct: number | null) {
  if (pct === null) return { label: "لا توجد بنود منطبقة", tone: "text-muted-foreground", fill: "bg-muted" };
  if (pct >= 90) return { label: "ممتاز", tone: "text-success", fill: "bg-success" };
  if (pct >= 75) return { label: "جيد", tone: "text-info", fill: "bg-info" };
  if (pct >= 60) return { label: "يحتاج متابعة", tone: "text-warning", fill: "bg-warning" };
  return { label: "يحتاج خطة علاجية", tone: "text-destructive", fill: "bg-destructive" };
}
export function conductMetrics(items: ConductMarks) {
  const scores = CONDUCT_ITEMS.map((it) => items[it.id]?.s).filter((s): s is number & ConductScore => typeof s === "number");
  const answered = CONDUCT_ITEMS.filter((it) => items[it.id]?.s !== undefined).length;
  const percentage = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / (scores.length * 4) * 100) : null;
  const alerts = CONDUCT_ITEMS.filter((it) => { const s = items[it.id]?.s; return s === 1 || (SENSITIVE_ITEMS.includes(it.id) && typeof s === "number" && s <= 2); });
  return { answered, completed: answered === 15, percentage, alerts };
}
export function markRemainingCommitted(items: ConductMarks): ConductMarks {
  return Object.fromEntries(CONDUCT_ITEMS.map(({ id }) => [id, items[id]?.s !== undefined ? items[id] : { ...items[id], s: 3, v: items[id]?.v ?? false, n: items[id]?.n ?? "" }]));
}
export function noteOverdue(date: string, status: string, today: string) {
  return status === "open" && (Date.parse(today + "T12:00:00Z") - Date.parse(date + "T12:00:00Z")) / 86400000 > 14;
}
export function conductCsv(rows: string[][]) {
  const cell = (s: string) => '"' + (/^[=+@\-\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""') + '"';
  return "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
export const conductToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());