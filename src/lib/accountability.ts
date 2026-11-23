import "@/lib/pdf-stream-polyfill";
/** المساءلات: قوالب PDF تُعبأ بتركيب النصوص فوق صفحات الملف الأصلي دون تغيير تصميمه. */
export type Kind = "absence" | "lateness" | "statement" | "minutes";
export type Field = { key: string; label: string; page: number; x: number; y: number; size: number; custom?: boolean };
export type Rec = {
  id?: string; minutes_no?: number | null; kind: Kind; person_id: string | null; person_name: string; is_staff: boolean; national_id: string; position: string;
  record_date: string; date_to: string | null; days: number | null; late_type: string; late_duration: string; values: Record<string, string>;
};

export const KINDS: { key: Kind; label: string; hint: string }[] = [
  { key: "absence", label: "مساءلة الغياب", hint: "الفترة من وإلى ومدة الغياب" },
  { key: "lateness", label: "مساءلة التأخر", hint: "نوع التأخر ومدته" },
  { key: "statement", label: "الإفادات", hint: "قالب إفادة قابل للتعبئة" },
  { key: "minutes", label: "المحاضر", hint: "قالب محضر قابل للتعبئة" },
];

export const LATE_TYPES = [
  "التأخر الصباحي", "التأخر عن دخول الحصة", "الخروج قبل نهاية الحصة", "الخروج قبل نهاية الدوام", "عدم حضور حصة الانتظار",
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => `عدم حضور الحصة ${"٠١٢٣٤٥٦٧٨٩"[n]}`),
];

const COMMON = [["name", "اسم الموظف"], ["national_id", "السجل المدني"], ["position", "العمل الحالي"], ["specialty", "التخصص"], ["today_h", "تاريخ اليوم (هجري)"]] as const;
export const BUILTIN: Record<Kind, readonly (readonly [string, string])[]> = {
  absence: [...COMMON, ["from_h", "الغياب من (هجري)"], ["to_h", "الغياب إلى (هجري)"], ["days", "مدة الغياب"], ["day_name", "يوم الغياب"]],
  lateness: [...COMMON, ["date_h", "تاريخ التأخر (هجري)"], ["day_name", "اليوم"], ["late_type", "نوع التأخر"], ["late_duration", "مدة التأخر"]],
  statement: [...COMMON, ["date_h", "التاريخ (هجري)"]],
  minutes: [...COMMON, ["date_h", "التاريخ (هجري)"]],
};

const AR = "٠١٢٣٤٥٦٧٨٩";
export const ar = (s: string | number) => String(s).replace(/[0-9]/g, (d) => AR.charAt(Number(d)));
export function hijri(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso + "T12:00:00");
  const p = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura-nu-arab", { day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  // علامة RLM بين الأجزاء تُبقي اليوم يمينًا والسنة يسارًا في الاتجاه العربي
  return `${g("day")}\u200F/${g("month")}\u200F/${g("year")}\u200F هـ`;
}
export const dayName = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat("ar-SA", { weekday: "long" }).format(new Date(iso + "T12:00:00")) : "");
export const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

export function fieldValue(key: string, r: Rec): string {
  switch (key) {
    case "name": return r.person_name;
    case "national_id": return ar(r.national_id);
    case "position": return r.position;
    case "specialty": return r.values["specialty"] ?? "";
    case "today_h": return hijri(todayIso());
    case "from_h": case "date_h": return hijri(r.record_date);
    case "to_h": return hijri(r.date_to ?? r.record_date);
    case "days": return r.days ? `${ar(r.days)} ${r.days === 1 ? "يوم" : r.days === 2 ? "يومان" : r.days <= 10 ? "أيام" : "يومًا"}` : "";
    case "day_name": return dayName(r.record_date);
    case "late_type": return r.late_type;
    case "late_duration": return r.late_duration.trim() ? `علماً بأن ساعات التأخر / الهدر المرصودة ${r.late_duration.trim()}` : "";
    default: return r.values[key] ?? "";
  }
}

export async function pdfToPages(blob: Blob, scale = 2) {
  for (const proto of [Map.prototype, WeakMap.prototype] as unknown as Record<string, unknown>[]) {
    if (!proto["getOrInsertComputed"]) Object.defineProperty(proto, "getOrInsertComputed", { configurable: true, writable: true, value(this: Map<unknown, unknown>, k: unknown, make: (k: unknown) => unknown) { if (!this.has(k)) this.set(k, make(k)); return this.get(k); } });
    if (!proto["getOrInsert"]) Object.defineProperty(proto, "getOrInsert", { configurable: true, writable: true, value(this: Map<unknown, unknown>, k: unknown, v: unknown) { if (!this.has(k)) this.set(k, v); return this.get(k); } });
  }
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
  const pages: { src: string; w: number; h: number }[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
    const page = await doc.getPage(i), vp = page.getViewport({ scale });
    const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
    const ctx = c.getContext("2d"); if (!ctx) continue;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
    pages.push({ src: c.toDataURL("image/jpeg", 0.92), w: vp.width, h: vp.height });
  }
  return pages;
}

const KEYWORDS: Record<string, string[]> = {
  name: ["اسم الموظف", "اسم المعلم", "اسم الموظفة", "الاسم"],
  national_id: ["السجل المدني", "رقم السجل", "رقم الهوية", "السجل"],
  position: ["العمل الحالي", "المسمى الوظيفي", "الوظيفة", "العمل"],
  specialty: ["التخصص", "المادة"],
  from_h: ["من تاريخ", "اعتبارًا من", "اعتبارا من"],
  to_h: ["إلى تاريخ", "الى تاريخ", "حتى تاريخ"],
  days: ["مدة الغياب", "عدد أيام", "عدد الأيام"],
  day_name: ["يوم الغياب", "اليوم"],
  date_h: ["تاريخ التأخر", "التاريخ"],
  today_h: ["التاريخ"],
  late_type: ["نوع التأخر", "نوع المخالفة", "سبب المساءلة"],
  late_duration: ["مدة التأخر", "عدد الساعات", "المدة"],
};
const norm = (s: string) => s.replace(/[ـ:：\s.…]+/g, " ").replace(/[إأآ]/g, "ا").trim();

/** يقرأ نصوص النموذج ويضع كل حقل تلقائيًا يسار عنوانه (مثل «الاسم:») فلا يحتاج المستخدم إلى تحديد المواضع. */
export async function autoDetect(blob: Blob, kind: Kind): Promise<Field[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
  const items: { page: number; str: string; rev: string; x: number; y: number; h: number }[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
    const page = await doc.getPage(i), vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    for (const it of tc.items as { str?: string; transform?: number[]; height?: number }[]) {
      if (!it.str?.trim() || !it.transform) continue;
      const [vx, vy] = vp.convertToViewportPoint(it.transform[4]!, it.transform[5]!);
      items.push({ page: i - 1, str: norm(it.str), rev: norm([...it.str].reverse().join("")), x: vx / vp.width, y: vy / vp.height, h: (it.height || 10) / vp.height });
    }
  }
  const used = new Set<number>(); const out: Field[] = [];
  for (const [key, label] of BUILTIN[kind]) {
    for (const kw of KEYWORDS[key] ?? []) {
      const k = norm(kw);
      const idx = items.findIndex((it, i) => !used.has(i) && (it.str.includes(k) || it.rev.includes(k)));
      if (idx < 0) continue;
      const it = items[idx]!; used.add(idx);
      // pdf.js يعطي بداية النص من اليسار؛ نقدّر نهاية العنوان العربي بطول النص ثم نكتب يساره
      out.push({ key, label, page: it.page, x: Math.max(0.05, it.x - 0.012), y: it.y, size: 12 });
      break;
    }
  }
  return out;
}

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/** يركّب قيم الحقول فوق صفحات القالب. x = الحافة اليمنى للنص (نسبة من العرض)، y = خط النص (نسبة من الارتفاع). */
export async function compose(pages: { src: string; w: number; h: number }[], fields: Field[], r: Rec) {
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  await document.fonts?.ready;
  const out: string[] = [];
  for (let p = 0; p < pages.length; p++) {
    const pg = pages[p]!; const img = await loadImg(pg.src);
    const c = document.createElement("canvas"); c.width = pg.w; c.height = pg.h;
    const ctx = c.getContext("2d")!; ctx.drawImage(img, 0, 0, pg.w, pg.h);
    ctx.direction = "rtl"; ctx.textAlign = "right"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#0b1d4a";
    for (const f of fields.filter((x) => x.page === p)) {
      const v = fieldValue(f.key, r); if (!v) continue;
      const px = (f.size / 595) * pg.w; ctx.font = `bold ${px}px ${font}`;
      v.split("\n").forEach((line, i) => ctx.fillText(line, f.x * pg.w, f.y * pg.h + i * px * 1.45));
    }
    out.push(c.toDataURL("image/jpeg", 0.92));
  }
  return out;
}

export async function toPdf(images: string[], pages: { w: number; h: number }[]) {
  const { jsPDF } = await import("jspdf");
  const first = pages[0]!; const land = first.w > first.h;
  const pdf = new jsPDF({ orientation: land ? "landscape" : "portrait", unit: "mm", format: "a4" });
  images.forEach((src, i) => {
    const pg = pages[i]!; const l = pg.w > pg.h;
    if (i) pdf.addPage("a4", l ? "landscape" : "portrait");
    pdf.addImage(src, "JPEG", 0, 0, l ? 297 : 210, l ? 210 : 297, undefined, "FAST");
  });
  return pdf;
}
