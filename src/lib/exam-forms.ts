// نماذج ومحاضر الاختبارات القابلة للتعبئة: نصوصها منقولة من ملف أعمال الاختبارات المعتمد.
export type ExamFieldType = "text" | "date" | "time" | "area" | "choice" | "multi" | "person";
export type ExamField = { key: string; label: string; type?: ExamFieldType; options?: string[]; req?: boolean };
export type ExamSignerRow = { role?: string };
export type ExamBlock =
  | { t: "text"; lines: string[] }
  | { t: "grid"; keys: string[]; cols?: number; title?: string }
  | { t: "area"; key: string; title: string; fixed?: string[] }
  | { t: "choice"; key: string; title?: string }
  | { t: "signers"; key: string; title?: string; rows: ExamSignerRow[]; job?: boolean; firstLabel?: string; extra?: string }
  | { t: "boxes"; key: string; items: string[] }
  | { t: "principal"; approve?: boolean }
  | { t: "signline"; items: string[] };
export type ExamFormDef = { id: string; no: number; title: string; fields: ExamField[]; blocks: ExamBlock[]; notes: string[] };
export type ExamFormValues = Record<string, string>;

const DAY: ExamField = { key: "date", label: "اليوم والتاريخ", type: "date", req: true };
const PERIOD: ExamField = { key: "period", label: "الفترة", type: "choice", options: ["الأولى", "الثانية"] };
const SUBJECT: ExamField = { key: "subject", label: "المادة" };
const GRADE: ExamField = { key: "grade", label: "الصف/ المستوى" };
const STUDENT: ExamField = { key: "student", label: "اسم الطالب", req: true };
const KEEP = "يحفظ بملف أعمال الاختبارات.";

export const EXAM_FORMS: ExamFormDef[] = [
  {
    id: "sub_proctor", no: 28, title: "محضر دخول معلم ملاحظ بديل",
    fields: [DAY, PERIOD, { key: "reserve", label: "المعلم الملاحظ (احتياط)", type: "person", req: true }, { key: "committee_no", label: "رقم لجنة الاختبار" }, { key: "place", label: "مقر اللجنة" }, { key: "original", label: "المعلم الملاحظ (أساسي)", type: "person" }, { key: "reason", label: "السبب", type: "area" }],
    blocks: [
      { t: "text", lines: ["إنه في يوم: {date:day} وتاريخ: {date} الفترة: {period} تم تأمين:", "المعلم الملاحظ (احتياط) / {reserve}", "لدخول لجنة اختبار رقم: {committee_no} ومقرها: {place}", "بديلاً عن المعلم الملاحظ (أساسي) / {original}", "وذلك بسبب: {reason}"] },
      { t: "signers", key: "sup", title: "لجنة الإشراف والملاحظة:", rows: [{ role: "رئيس اللجنة" }, { role: "عضواً" }, { role: "المعلم الملاحظ البديل" }] },
      { t: "principal" },
    ],
    notes: [KEEP],
  },
  {
    id: "open_envelope", no: 29, title: "محضر فتح مظروف أسئلة",
    fields: [DAY, PERIOD, SUBJECT, GRADE, { key: "time", label: "ساعة فتح المظروف", type: "time" }, { key: "state", label: "حالة المظروف", type: "choice", options: ["سليم", "غير سليم"] }],
    blocks: [
      { t: "grid", keys: ["date:day", "date", "period", "subject", "grade"], cols: 5 },
      { t: "text", lines: ["تم فتح مظروف الأسئلة عند الساعة ({time}) ووجد: {state} وتم تحرير محضر بذلك."] },
      { t: "signers", key: "members", title: "أعضاء اللجنة", job: true, rows: [{ role: "رئيساً" }, { role: "عضواً" }, { role: "عضواً" }, { role: "عضواً" }] },
      { t: "principal" },
    ],
    notes: ["تفتح مظاريف الأسئلة قبل بدء الاختبار بـ ( 15 ) دقيقة.", "يمنع فتح أظرف نماذج الإجابة إلا بعد التأكد من استلام جميع أوراق الإجابة من الطلبة.", KEEP],
  },
  {
    id: "secrecy_breach", no: 30, title: "محضر الإخلال بسرية الأسئلة",
    fields: [DAY, SUBJECT, GRADE, { key: "desc", label: "وصف الخلل", type: "area", req: true }, { key: "evidence", label: "تبين ذلك من خلال", type: "area" }, { key: "actions", label: "الإجراءات المتخذة", type: "area" }],
    blocks: [
      { t: "text", lines: ["أنه في يوم {date:day} الموافق {date} تم اكتشاف إخلال بسرية أسئلة مادة {subject} للصف/ المستوى {grade}"] },
      { t: "area", key: "desc", title: "أولاً: وصف الخلل:" },
      { t: "area", key: "evidence", title: "وقد تبين لنا ذلك من خلال:" },
      { t: "signers", key: "sup", title: "لجنة الإشراف والملاحظة:", rows: [{ role: "رئيس اللجنة" }, { role: "عضواً" }, { role: "عضواً" }] },
      { t: "area", key: "actions", title: "ثانياً: عليه تم اتخاذ الإجراءات التالية:" },
      { t: "signers", key: "ach", title: "لجنة التحصيل الدراسي:", rows: [{}, {}, {}] },
      { t: "principal" },
    ],
    notes: ["وفق ما ورد في القاعدة الثالثة عشر من القواعد التنفيذية للائحة تقويم الطالب.", "وفق ما ورد في الفصل الرابع من أنظمة وإجراءات الاختبارات.", "تحفظ بملف أعمال الاختبارات.", "صورة فورية لمكتب التعليم."],
  },
  {
    id: "conduct_breach", no: 31, title: "محضر الإخلال بسير الاختبارات",
    fields: [DAY, { key: "desc", label: "وصف الخلل", type: "area", req: true }, { key: "evidence", label: "تبين ذلك من خلال", type: "area" }, { key: "actions", label: "إجراءات أخرى متخذة", type: "area" }],
    blocks: [
      { t: "text", lines: ["أنه في يوم {date:day} الموافق {date} تم اكتشاف إخلال بسير الاختبارات"] },
      { t: "area", key: "desc", title: "أولاً: وصف الخلل:" },
      { t: "area", key: "evidence", title: "وقد تبين لنا ذلك من خلال:" },
      { t: "signers", key: "sup", title: "لجنة الإشراف والملاحظة:", rows: [{ role: "رئيس اللجنة" }, { role: "عضواً" }, { role: "عضواً" }] },
      { t: "area", key: "actions", title: "ثانياً: عليه تم اتخاذ الإجراءات التالية:", fixed: ["إبلاغ مكتب التعليم بصورة فورية."] },
      { t: "signers", key: "ach", rows: [{}, {}, {}] },
      { t: "principal" },
    ],
    notes: ["وفق ما ورد في القاعدة الثالثة عشر من القواعد التنفيذية للائحة تقويم الطالب.", "وفق ما ورد في الفصل الرابع من أنظمة وإجراءات الاختبارات.", "تحفظ بملف أعمال الاختبارات.", "صورة فورية لمكتب التعليم."],
  },
  {
    id: "late_pledge", no: 32, title: "تعهد طالب تأخر عن الاختبار بما لا يتجاوز خمس عشرة دقيقة",
    fields: [STUDENT, GRADE, { key: "track", label: "المسار" }, DAY, PERIOD, SUBJECT, { key: "start", label: "وقت بدء الاختبار", type: "time" }, { key: "arrival", label: "وقت حضور الطالب", type: "time" }, { key: "delay", label: "مقدار التأخر" }],
    blocks: [
      { t: "grid", keys: ["student"], cols: 1 },
      { t: "grid", keys: ["grade", "track", "date:day", "date", "period", "subject"], cols: 2 },
      { t: "grid", keys: ["start", "arrival", "delay"], cols: 3 },
      { t: "text", lines: ["أتعهد أنا الطالب / {student} الالتزام بالحضور المبكر أيام الاختبارات وعدم تكرار التأخر، وأشعرت أنه في حال التكرار يتم حسم درجة من درجات المواظبة عن كل تأخر وعلى ذلك أوقع ...................."] },
      { t: "boxes", key: "heads", items: ["رئيس لجنة الإشراف والملاحظة", "رئيس لجنة التحكم والضبط"] },
    ],
    notes: ["يسجل في بيان المتأخرين.", "في حالة التكرار يطبق على الطالب لائحة السلوك والمواظبة.", "يحفظ بملف أعمال الاختبارات مع البيان."],
  },
  {
    id: "late_report", no: 34, title: "محضر تأخر طالب عن الاختبار أكثر من خمس عشرة دقيقة وبما لا يتجاوز نصف الزمن/ تكرار تأخر",
    fields: [STUDENT, { key: "nid", label: "رقم الهوية" }, { key: "times", label: "عدد مرات التأخير" }, GRADE, { key: "track", label: "المسار" }, DAY, PERIOD, SUBJECT, { key: "start", label: "وقت بدء الاختبار", type: "time" }, { key: "arrival", label: "وقت حضور الطالب", type: "time" }, { key: "delay", label: "مقدار التأخر" }, { key: "proctor", label: "اسم الملاحظ", type: "person" },
      { key: "reasons", label: "أسباب التأخر/ تكرار التأخر", type: "area" },
      { key: "decision", label: "قرار لجنة التحكم والضبط", type: "multi", options: ["قبول عذر الطالب ويدخل الاختبار", "عدم قبول عذر الطالب ولا يدخل الاختبار", "يحسم على الطالب درجة من درجات السلوك"] },
      { key: "other", label: "إجراء آخر" }],
    blocks: [
      { t: "grid", keys: ["student"], cols: 1 },
      { t: "grid", keys: ["nid", "times", "grade", "track", "date:day", "date", "period", "subject", "start", "arrival", "delay", "sign:توقيع الطالب", "proctor", "sign:توقيع الملاحظ"], cols: 2 },
      { t: "boxes", key: "sup", items: ["رئيس لجنة الإشراف والملاحظة"] },
      { t: "area", key: "reasons", title: "أسباب التأخر/ تكرار التأخر حسب إفادة الطالب/ ولي أمره/ أوراق رسمية:" },
      { t: "text", lines: ["من المستحسن دراسة عذر الطالب ومنحه الموافقة من عدمها بشكل عاجل قبل السماح له بدخول الاختبار إذا سمح الوقت.", "بعد دراسة أسباب التأخر المقدمة من الطالب المذكور أعلاه وبناءً على ما توصلت له لجنة التحكم والضبط فقد تقرر ما يلي:", "{decision}", "إجراء آخر: {other}"] },
      { t: "boxes", key: "ctl", items: ["رئيس لجنة التحكم والضبط"] },
      { t: "principal", approve: true },
      { t: "signline", items: ["توقيع الطالب بالعلم", "توقيع ولي أمره بالعلم"] },
    ],
    notes: ["يسجل في بيان المتأخرين.", "يحفظ بملف أعمال الاختبارات مع البيان."],
  },
  {
    id: "violation", no: 36, title: "محضر مخالفة الأنظمة والتعليمات",
    fields: [DAY, PERIOD, SUBJECT, STUDENT, { key: "seat", label: "رقم الجلوس" }, GRADE, { key: "repeat", label: "تكرار المخالفة", type: "choice", options: ["المرة الأولى", "المرة الثانية", "المرة الثالثة"] }, { key: "scope", label: "نوع المخالفة", type: "choice", options: ["فردي", "جماعي"] }, { key: "desc", label: "وصف المخالفة", type: "area", req: true }, { key: "actions", label: "الإجراءات المتخذة", type: "area" }],
    blocks: [
      { t: "grid", keys: ["date:day", "date", "period", "subject"], cols: 2 },
      { t: "grid", title: "بيانات الطالب:", keys: ["student", "seat", "grade", "sign:التوقيع"], cols: 4 },
      { t: "choice", key: "repeat", title: "تكرار المخالفة:" },
      { t: "choice", key: "scope", title: "وصف المخالفة:" },
      { t: "area", key: "desc", title: "" },
      { t: "area", key: "actions", title: "الإجراءات المتخذة:" },
      { t: "signers", key: "auth", title: "المصادقة:", rows: [{}, {}, {}] },
      { t: "principal" },
    ],
    notes: ["يوضح مدير المدرسة الإجراء المتخذ نحو المخالفة.", KEEP],
  },
  {
    id: "cheating", no: 36.5, title: "محضر غش طالب",
    fields: [{ ...STUDENT, label: "اسم الطالب رباعياً" }, { key: "seat", label: "رقم الجلوس" }, { key: "grade", label: "الصف" }, SUBJECT, PERIOD, { key: "term", label: "الفصل الدراسي", type: "choice", options: ["الأول", "الثاني"] }, DAY, { key: "method", label: "وسيلة الغش", type: "area", req: true }, { key: "supervisor", label: "مشرف اللجان", type: "person" }],
    blocks: [
      { t: "grid", keys: ["student", "seat"], cols: 2 },
      { t: "grid", keys: ["grade", "subject", "period", "term", "date:day", "date"], cols: 6 },
      { t: "area", key: "method", title: "وسيلة الغش:" },
      { t: "grid", keys: ["student", "sign:التوقيع"], cols: 2 },
      { t: "signers", key: "proctors", rows: [{}, {}], firstLabel: "اسم الملاحظ", extra: "رقم اللجنة" },
      { t: "grid", title: "مشرف اللجان", keys: ["supervisor", "sign:التوقيع"], cols: 2 },
      { t: "principal" },
    ],
    notes: ["عند حدوث حالة غش يتم استدعاء مشرف اللجان.", "يسلم محضر الغش لرئيس لجنة التحكم والضبط ويحفظ في الملف الخاص بحالات الغش.", "على أعضاء لجنة التحكم والضبط التأكد من اكتمال المحضر من البيانات والتواقيع.", "يرفق صورة من محضر الغش مع ورقة الإجابة."],
  },
  {
    id: "absence", no: 37, title: "محضر غياب طالب عن الاختبار",
    fields: [STUDENT, { key: "seat", label: "رقم الجلوس" }, DAY, PERIOD, { key: "committee_no", label: "اللجنة" }, SUBJECT, GRADE],
    blocks: [
      { t: "grid", keys: ["student", "seat", "date:day", "date", "period", "committee_no", "subject", "grade"], cols: 2 },
      { t: "signers", key: "auth", title: "المصادقة:", rows: [{ role: "رئيس لجنة الإشراف والملاحظة" }, { role: "عضو لجنة الإشراف والملاحظة" }, { role: "ملاحظ اللجنة" }] },
      { t: "principal" },
    ],
    notes: ["يوضع محضر الغياب حسب رقم جلوس الطالب في تسلسل أوراق الإجابة.", "يسجل في بيان الغائبين."],
  },
];

export const examFormDef = (id: string | undefined) => EXAM_FORMS.find((f) => f.id === id);
export const signerKey = (block: string, row: number, part: "name" | "role" | "job" | "extra") => `${block}_${row}_${part}`;
export const BLANK = "....................";

/** قيمة حقل للعرض: التاريخ هجريًا، واليوم باسمه، والاختيارات بمربعات. */
export function examFieldText(def: ExamFormDef, values: ExamFormValues, token: string, fmt: { date: (iso: string) => string; day: (iso: string) => string }): string {
  const [key = "", mod] = token.split(":");
  const field = def.fields.find((f) => f.key === key);
  const value = (values[key] ?? "").trim();
  if (field?.type === "date") return value ? (mod === "day" ? fmt.day(value) : fmt.date(value)) : BLANK;
  if (field?.type === "choice" || field?.type === "multi") {
    const picked = value.split("|");
    return (field.options ?? []).map((o) => `${picked.includes(o) ? "☑" : "☐"} ${o}`).join("    ");
  }
  return value || BLANK;
}

export const fillExamText = (def: ExamFormDef, values: ExamFormValues, line: string, fmt: { date: (iso: string) => string; day: (iso: string) => string }) =>
  line.replace(/\{([^}]+)\}/g, (_, token: string) => examFieldText(def, values, token, fmt));

export function gridLabel(def: ExamFormDef, token: string): string {
  const [key = "", mod] = token.split(":");
  if (key === "sign") return mod ?? "التوقيع";
  const field = def.fields.find((f) => f.key === key);
  if (field?.type === "date") return mod === "day" ? "اليوم" : "التاريخ";
  return field?.label ?? key;
}

/** أول نقص يمنع الحفظ، أو null عند اكتمال الحقول الإلزامية. */
export function examFormIssue(def: ExamFormDef, values: ExamFormValues): string | null {
  const missing = def.fields.find((f) => f.req && !(values[f.key] ?? "").trim());
  return missing ? `أدخل ${missing.label}` : null;
}

/** ما يُحفظ: معرّف النموذج وقيم حقوله وتواقيعه فقط، دون مفاتيح غريبة. */
export function examFormData(def: ExamFormDef, values: ExamFormValues, principal: string): ExamFormValues {
  const out: ExamFormValues = { form: def.id, principal: (values["principal"] ?? principal).trim() };
  for (const f of def.fields) out[f.key] = (values[f.key] ?? "").trim();
  for (const b of def.blocks) {
    if (b.t === "signers") b.rows.forEach((row, i) => {
      out[signerKey(b.key, i, "name")] = (values[signerKey(b.key, i, "name")] ?? "").trim();
      out[signerKey(b.key, i, "role")] = (values[signerKey(b.key, i, "role")] ?? row.role ?? "").trim();
      if (b.job) out[signerKey(b.key, i, "job")] = (values[signerKey(b.key, i, "job")] ?? "").trim();
      if (b.extra) out[signerKey(b.key, i, "extra")] = (values[signerKey(b.key, i, "extra")] ?? "").trim();
    });
    if (b.t === "boxes") b.items.forEach((_, i) => { out[signerKey(b.key, i, "name")] = (values[signerKey(b.key, i, "name")] ?? "").trim(); });
  }
  return out;
}

export const examFormSummary = (def: ExamFormDef, values: ExamFormValues) =>
  [values["student"] || values["reserve"] || values["subject"], values["grade"], values["period"] && `الفترة ${values["period"]}`].filter(Boolean).join(" · ");
