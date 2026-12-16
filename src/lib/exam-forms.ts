import { compareGradeLabels } from "@/lib/grade-order";
import { EXAM_CARD_AFTER, EXAM_CARD_BEFORE, EXAM_CARD_DURING, EXAM_CARD_NEEDS, EXAM_MEETING_FIRST, EXAM_MEETING_SECOND } from "@/lib/exam-file-texts";
// نماذج ومحاضر الاختبارات القابلة للتعبئة: نصوصها منقولة من ملف أعمال الاختبارات المعتمد.
export type ExamFieldType = "text" | "date" | "time" | "area" | "choice" | "multi" | "person";
export type ExamField = { key: string; label: string; type?: ExamFieldType; options?: string[]; req?: boolean };
export type ExamSignerRow = { role?: string };
export type ExamColType = "text" | "num" | "date" | "day" | "daydate" | "person" | "choice" | "sign" | "namesign";
export type ExamCol = { key: string; label: string; type?: ExamColType; of?: string; options?: string[]; group?: string };
export type ExamRow = Record<string, string>;
export type ExamMatrixCol = { key: string; label: string; group?: string; type?: "text" | "time" | "tick" | "status" | "blank"; options?: string[] };
export type ExamBlock =
  | { t: "text"; lines: string[] }
  | { t: "grid"; keys: string[]; cols?: number; title?: string }
  | { t: "area"; key: string; title: string; fixed?: string[] }
  | { t: "choice"; key: string; title?: string }
  | { t: "signers"; key: string; title?: string; rows: ExamSignerRow[]; job?: boolean; firstLabel?: string; extra?: string }
  | { t: "boxes"; key: string; items: string[] }
  | { t: "principal"; approve?: boolean; dated?: boolean }
  | { t: "matrix"; key: string; title?: string; head: string[]; rows: string[]; pair?: string[]; cols: ExamMatrixCol[] }
  | { t: "signline"; items: string[] }
  | { t: "rows"; key: string; title?: string; cols: ExamCol[]; min: number; index?: boolean; sum?: string[] }
  | { t: "tally"; rows: string; by: string; label: string; count: string; title?: string };
export type ExamFormDef = { id: string; no: number; title: string; group?: string; landscape?: boolean; flow?: boolean; fields: ExamField[]; blocks: ExamBlock[]; notesTitle?: string; notes: string[] };
export type ExamFormValues = Record<string, string>;

const DAY: ExamField = { key: "date", label: "اليوم والتاريخ", type: "date", req: true };
const PERIOD: ExamField = { key: "period", label: "الفترة", type: "choice", options: ["الأولى", "الثانية"] };
const SUBJECT: ExamField = { key: "subject", label: "المادة" };
const GRADE: ExamField = { key: "grade", label: "الصف/ المستوى" };
const STUDENT: ExamField = { key: "student", label: "اسم الطالب", req: true };
const KEEP = "يحفظ بملف أعمال الاختبارات.";

const TRACK: ExamField = { key: "track", label: "المسار" };
const C_STUDENT: ExamCol = { key: "student", label: "اسم الطالب" };
const C_GRADE: ExamCol = { key: "grade", label: "الصف/ المستوى" };
const C_TRACK: ExamCol = { key: "track", label: "المسار" };
const C_SEAT: ExamCol = { key: "seat", label: "رقم الجلوس" };
const C_SUBJECT: ExamCol = { key: "subject", label: "المادة" };
const C_PERIOD: ExamCol = { key: "period", label: "الفترة", type: "choice", options: ["الأولى", "الثانية"] };
const WEEK_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس"];
const LATE_COLS: ExamCol[] = [C_STUDENT, C_GRADE, C_TRACK, { key: "day", label: "اليوم", type: "day", of: "date" }, { key: "date", label: "التاريخ", type: "date" }, C_PERIOD, C_SUBJECT, { key: "delay", label: "مقدار التأخر" }, { key: "notes", label: "إيضاحات" }];
const NS = (key: string, label: string, group: string): ExamCol => ({ key, label, group, type: "namesign" });
const SG = (key: string, label: string, group: string): ExamCol => ({ key, label, group, type: "sign" });

const EXAM_LISTS: ExamFormDef[] = [
  {
    id: "committee_counts", no: 24, title: "أعداد الطلبة في اللجان", fields: [],
    blocks: [{ t: "rows", key: "rows", min: 20, cols: [{ key: "grade", label: "الصف" }, { key: "committee_no", label: "رقم اللجنة" }, { key: "count", label: "عدد الطلبة", type: "num" }], sum: ["count"] }],
    notes: [KEEP],
  },
  {
    id: "committee_students", no: 25, title: "كشف بأسماء الطلبة وفق اللجان",
    fields: [{ key: "committee", label: "اسم اللجنة", req: true }, { key: "place", label: "مقر اللجنة" }],
    blocks: [{ t: "grid", keys: ["committee", "place"], cols: 2 }, { t: "rows", key: "rows", index: true, min: 26, cols: [C_STUDENT, C_GRADE, C_TRACK, C_SEAT, { key: "notes", label: "ملاحظات" }] }],
    notes: [KEEP],
  },
  {
    id: "proctor_plan", no: 26, title: "الجدول العام لتوزيع الملاحظين على لجان الاختبارات", landscape: true,
    fields: [{ key: "week", label: "بداية الأسبوع (الأحد)", type: "date", req: true }],
    blocks: [
      { t: "rows", key: "rows", index: true, min: 20, cols: [{ key: "name", label: "اسم الملاحظ", type: "person" }, ...WEEK_DAYS.flatMap((d, i) => [{ key: `d${i}p1`, label: "الأولى", group: `${d} {week+${i}}` }, { key: `d${i}p2`, label: "الثانية", group: `${d} {week+${i}}` }])] },
      { t: "principal" },
    ],
    notes: ["يفرّغ الجدول العام على نموذج كشف بأسماء الملاحظين اليومي.", KEEP],
  },
  {
    id: "proctor_daily", no: 27, title: "كشف بأسماء الملاحظين اليومي",
    fields: [DAY, PERIOD],
    blocks: [
      { t: "grid", keys: ["date:day", "date", "period"], cols: 3 },
      { t: "rows", key: "rows", min: 16, cols: [{ key: "committee_no", label: "رقم اللجنة" }, { key: "place", label: "مقر اللجنة" }, C_SUBJECT, { key: "duration", label: "زمن الاختبار" }, { key: "name", label: "اسم الملاحظ", type: "person" }, { key: "sign", label: "التوقيع", type: "sign" }] },
      { t: "rows", key: "reserve", title: "الاحتياط", index: true, min: 3, cols: [{ key: "name", label: "اسم الملاحظ", type: "person" }, { key: "sign", label: "التوقيع", type: "sign" }] },
      { t: "principal" },
    ],
    notes: [KEEP],
  },
  {
    id: "late_list", no: 33, title: "بيان بأسماء الطلبة المتأخرين عن الاختبار بما لا يتجاوز خمس عشرة دقيقة", landscape: true, fields: [],
    blocks: [{ t: "rows", key: "rows", index: true, min: 15, cols: LATE_COLS }], notes: [KEEP],
  },
  {
    id: "late_list_over", no: 35, title: "بيان بأسماء الطلبة المتأخرين عن الاختبار أكثر من خمس عشرة دقيقة وبما لا يتجاوز نصف الزمن/ تكرار تأخر", landscape: true, fields: [],
    blocks: [{ t: "rows", key: "rows", index: true, min: 15, cols: LATE_COLS }], notes: [KEEP],
  },
  {
    id: "absence_daily", no: 38, title: "كشف الغياب اليومي للطلبة أيام الاختبارات",
    fields: [DAY],
    blocks: [{ t: "grid", keys: ["date:day", "date"], cols: 2 }, { t: "rows", key: "rows", min: 24, cols: [C_GRADE, C_TRACK, { key: "applicants", label: "عدد المتقدمين", type: "num" }, { key: "absent", label: "عدد الغائبين", type: "num" }, C_STUDENT, C_SEAT, C_PERIOD, C_SUBJECT] }],
    notes: [KEEP],
  },
  {
    id: "absence_by_subject", no: 39, title: "بيان حصر الطلبة الغائبين عن الاختبارات حسب المواد الدراسية", fields: [],
    blocks: [{ t: "rows", key: "rows", index: true, min: 22, cols: [C_STUDENT, C_GRADE, C_TRACK, C_SEAT, C_SUBJECT] }, { t: "tally", title: "الخلاصة:", rows: "rows", by: "subject", label: "المواد الدراسية", count: "عدد الطلبة الغائبين" }],
    notes: [KEEP],
  },
  {
    id: "call_sheet", no: 40, title: "كشف تسليم الطلبة أوراق الإجابة (كشف المناداة)", landscape: true,
    fields: [{ key: "committee_no", label: "رقم اللجنة", req: true }, GRADE, { key: "week_label", label: "الأسبوع" }, { key: "from", label: "من تاريخ", type: "date" }, { key: "to", label: "إلى تاريخ", type: "date" },
      ...WEEK_DAYS.flatMap((d, i) => [{ key: `s${i}a`, label: `مادة ${d} (١)` }, { key: `s${i}b`, label: `مادة ${d} (٢)` }]), { key: "proctor", label: "اسم الملاحظ", type: "person" as const }],
    blocks: [
      { t: "grid", keys: ["committee_no", "grade"], cols: 2 },
      { t: "text", lines: ["الأسبوع: {week_label} من الفترة: {from} إلى {to}"] },
      { t: "rows", key: "rows", index: true, min: 25, cols: [C_STUDENT, ...WEEK_DAYS.flatMap((d, i) => [{ key: `g${i}a`, label: `{s${i}a}`, group: d, type: "sign" as const }, { key: `g${i}b`, label: `{s${i}b}`, group: d, type: "sign" as const }])] },
      { t: "grid", keys: ["proctor", "sign:التوقيع"], cols: 2 },
    ],
    notes: ["يدون اسم الطالب الغائب في محضر غياب وفق النموذج رقم ( 36 )، ويقوم الملاحظ والمشرف على اللجنة بكتابة الاسم والتوقيع على المحضر.", "استلام أوراق الإجابات من الطلبة بعد نهاية الاختبارات والتوقيع بالاستلام.", "التأكد من عدد أوراق الإجابات عند الاستلام.", "ترتيب أوراق إجابة كل مادة حسب ترتيب الطلاب في اللجنة."],
  },
  {
    id: "papers_receipt", no: 41, title: "كشف استلام أوراق الإجابة من اللجان",
    fields: [GRADE, SUBJECT, DAY],
    blocks: [
      { t: "grid", keys: ["grade", "subject", "date:day", "date"], cols: 4 },
      { t: "rows", key: "rows", index: true, min: 22, cols: [{ key: "committee_no", label: "رقم اللجنة" }, { key: "applicants", label: "المتقدمون", type: "num" }, { key: "present", label: "الحاضرون", type: "num" }, { key: "absent", label: "الغائبون", type: "num" }, { key: "total", label: "المجموع", type: "num" }, { key: "reports", label: "عدد المحاضر", type: "num" }, { key: "notes", label: "الملاحظات" }], sum: ["applicants", "present", "absent", "total", "reports"] },
      { t: "boxes", key: "receiver", items: ["المستلم (عضو لجنة التحكم والضبط)"] },
    ],
    notes: [KEEP],
  },
  {
    id: "markers", no: 42, title: "بيان بأسماء المصححين والمراجعين والمدققين",
    fields: [SUBJECT, GRADE, TRACK, { key: "auditor", label: "مدقق أوراق الإجابة", type: "person" }],
    blocks: [
      { t: "grid", keys: ["subject", "grade", "track"], cols: 3 },
      { t: "rows", key: "rows", index: true, min: 3, cols: [{ key: "name", label: "الاسم", type: "person" }, { key: "mark", label: "تصحيح السؤال رقم" }, { key: "review", label: "مراجعة السؤال رقم" }, { key: "sign", label: "توقيعه", type: "sign" }] },
      { t: "grid", keys: ["auditor", "sign:تدقيق أوراق الإجابة وفق النموذج رقم (45) — التوقيع"], cols: 2 },
    ],
    notesTitle: "تعليمات التصحيح والمراجعة:",
    notes: [
      "على مدير المدرسة أو من ينوب عنه إعداد كشوف بأسماء وتواقيع المصححين والمراجعين والمدققين وفق ما ورد في الفصل الرابع ــ تاسعاً: تصحيح الاختبار ــ في أنظمة وإجراءات الاختبارات وفق النموذج رقم ( 42 ).",
      "يكون تقدير الدرجات طبقاً لنماذج الإجابة.",
      "يمنع فتح أظرف نماذج الإجابة إلا بعد التأكد من استلام جميع أوراق الإجابة من الطلبة.",
      "تُصحح أوراق إجابات الطلبة أولاً بأول بالمدرسة في المكان المخصص لذلك، ويمنع التصحيح خارجها مع مراعاة الدقة التامة، ويتم التصحيح بالقلم الأحمر والمراجعة والتدقيق بلون مغاير (الأسود)، ويكتفى باسم وتوقيع المعلم والمدقق على الظرف الخارجي.",
      "عند قيام الطالب بشطب إجابته الصحيحة وتدوين إجابة خاطئة؛ فإن كان مكملا فتصحح له في حال وضوحها ويعطى بموجبها نصف الدرجة المستحقة للفقرة أو السؤال أو حسب تقدير المعلم.",
      "يعامل الطالب عند قيامه بتدوين أكثر من إجابة للسؤال الواحد كما يلي: الأسئلة المقالية: تُصحح هذه الإجابات ويؤخذ متوسط الدرجة التي يحصل عليها من تلك الإجابات، ولا تُؤخذ الإجابة الصحيحة إلا إذا كانت تؤدي إلى نجاح الطالب عند إخراج الأوراق للمراجعة النهائية. الأسئلة الموضوعية: تعتبر الإجابة خاطئة.",
      "توضع إشارة ( ) على السؤال المتروك في حقل درجة السؤال وتدون كلمة (متروك) في حقل الكتابة.",
      "يُكتب في حقلي الدرجة (صفر) كتابةً إذا كانت درجة الطالب في السؤال (صفر).",
      "يقوم المعلم بتسليم المسؤول أوراق الإجابة متسلسلةً بعد الانتهاء من تصحيحها ومراجعتها، ويقوم المسؤول بالتوقيع على الكشوف المخصصة لتسليم أوراق الإجابة وفق النموذج رقم ( 41 ).",
      "تفحص أوراق الإجابة للتأكد من أن جميع الإجابات قد قدرت وروجعت ودققت مع كتابة الأسماء صريحة للمصححين والمراجعين والمدققين.",
      "تطبيق ضوابط التصحيح الآلي في أعمال الاختبارات (للمدارس المطبقة) وفق التعميم المنظم لذلك.",
    ],
  },
  {
    id: "grades_book", no: 49, title: "دفتر رصد درجات أعمال السنة واختبار نهاية الفصول الدراسية",
    fields: [{ key: "yr", label: "العام الدراسي" }, { key: "round", label: "الدور" }, GRADE],
    blocks: [{ t: "grid", keys: ["yr", "round", "grade"], cols: 1 }],
    notes: ["ملاحظة: يتم إعداد وطباعة سجل نتائج الطلبة (المبيضة) وفق ما ورد في مهام لجنة الرصد وإخراج النتائج الفقرة رقم (15) من الخطة."],
  },
  {
    id: "questions_handover", no: 50, title: "متابعة تسليم واستلام أسئلة ونماذج الإجابة وتصويرها وتغليفها", landscape: true, fields: [],
    blocks: [{ t: "rows", key: "rows", min: 15, cols: [
      ...([{ key: "teacher", label: "اسم المعلم", type: "person" }, C_SUBJECT, C_GRADE, C_TRACK, { key: "assigned", label: "تاريخ استلام قرار التكليف", type: "date" }, { key: "tsign", label: "توقيع المعلم", type: "sign" }] as ExamCol[]).map((c) => ({ ...c, group: "استلام المعلمين تكليف إعداد الأسئلة ونماذج الإجابة وتصويرها وتغليفها" })),
      ...([{ key: "q_env", label: "مظروف أصل الأسئلة" }, { key: "a_env", label: "مظروف أصل الإجابة" }, { key: "s_env", label: "مظاريف أسئلة الطلاب" }, { key: "delivered", label: "تاريخ التسليم", type: "date" }, { key: "dsign", label: "التوقيع", type: "sign" }, { key: "notes", label: "ملاحظات" }] as ExamCol[]).map((c) => ({ ...c, group: "استلام الوكيل" })),
    ] }],
    notes: [KEEP],
  },
  {
    id: "audit_notes", no: 51, title: "ملاحظات لجنة التدقيق على أوراق إجابات الطلبة", landscape: true,
    fields: [{ key: "subject", label: "اسم المادة", req: true }, GRADE, TRACK, { key: "auditor", label: "مدقق المادة", type: "person" }],
    blocks: [
      { t: "grid", keys: ["subject", "grade", "track"], cols: 3 },
      { t: "rows", key: "rows", index: true, min: 6, cols: [C_STUDENT, C_SEAT, { key: "where", label: "موقع الملاحظة" }, { key: "kind", label: "نوع الملاحظة", type: "choice", options: ["التصحيح", "جمع الفقرات", "نقل الدرجة في المرايا", "جمع المرايا", "نقل الدرجة في الكشف", "أخرى"] }, { key: "before", label: "قبل", group: "الدرجة" }, { key: "after", label: "بعد", group: "الدرجة" }, { key: "final", label: "المجموع النهائي بعد التعديل" }, { key: "teacher", label: "الاسم", group: "معلم المادة", type: "person" }, { key: "tsign", label: "التوقيع", group: "معلم المادة", type: "sign" }] },
      { t: "text", lines: ["مهام المدقق:", "التأكد من وجود صورة من الإجابة النموذجية وكشوف الرصد.", "مراجعة جميع فقرات السؤال والتأكد من تصحيحها وحصول الفقرة على الدرجة المخصصة.", "مراجعة درجات جميع فقرات السؤال والتأكد من صحة نقل الدرجة إلى المرايا.", "مراجعة جمع درجات جميع الأسئلة من المرايا.", "مراجعة نقل درجة الطالب في كشف الرصد."] },
      { t: "grid", keys: ["auditor", "sign:التوقيع"], cols: 2 },
    ],
    notes: [KEEP],
  },
  {
    id: "papers_flow", no: 52, title: "متابعة سير أوراق الإجابة", landscape: true,
    fields: [GRADE, TRACK],
    blocks: [
      { t: "grid", keys: ["grade", "track"], cols: 2 },
      { t: "rows", key: "rows", min: 10, cols: [{ key: "date", label: "اليوم", type: "daydate" }, C_SUBJECT, { key: "count", label: "عدد أوراق الإجابة", type: "num" },
        NS("r1", "الاستلام من لجنة التحكم والضبط", "لجنة التصحيح والمراجعة"), SG("c1", "تصحيح", "لجنة التصحيح والمراجعة"), SG("c2", "تدقيق", "لجنة التصحيح والمراجعة"),
        NS("r2", "الاستلام من لجنة التصحيح والمراجعة", "لجنة التحكم والضبط"),
        NS("r3", "الاستلام من لجنة التحكم والضبط", "لجنة الرصد وإخراج النتائج"), SG("c3", "رصد في نظام نور", "لجنة الرصد وإخراج النتائج"), SG("c4", "طباعة الكشف", "لجنة الرصد وإخراج النتائج"),
        NS("r4", "الاستلام من لجنة الرصد وإخراج النتائج", "لجنة التحكم والضبط "),
        NS("r5", "الاستلام من لجنة التحكم والضبط", "لجنة التصحيح والمراجعة "), SG("c5", "مطابقة الكشف مع أوراق الإجابة", "لجنة التصحيح والمراجعة "),
        NS("r6", "الاستلام النهائي والحفظ", "لجنة التحكم والضبط  ")] },
    ],
    notes: [KEEP],
  },
];

const EXAM_MINUTES: ExamFormDef[] = [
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
      { t: "grid", keys: ["grade", "subject", "period", "term", "date:day", "date"], cols: 3 },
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

const YR: ExamField = { key: "yr", label: "العام الدراسي" };
const TERM: ExamField = { key: "term", label: "الفصل الدراسي", type: "choice", options: ["الأول", "الثاني"] };
const DOR: ExamField = { key: "dor", label: "الدور", type: "choice", options: ["الأول", "الثاني"] };
const NID: ExamField = { key: "nid", label: "رقم الهوية" };
const DONE: ExamMatrixCol[] = [{ key: "st", label: "التنفيذ", type: "status", options: ["تم", "لا"] }, { key: "note", label: "ملاحظات على التنفيذ" }];
const card = (id: string, no: number, title: string, rows: string[]): ExamFormDef => ({ id, no, title, flow: true, fields: [], blocks: [{ t: "matrix", key: "m", head: ["العمل المطلوب"], rows, cols: DONE }], notes: [KEEP] });
const envelope = (id: string, no: number, title: string): ExamFormDef => ({
  id, no, title,
  fields: [YR, TERM, DOR, { key: "qkind", label: "الأسئلة", type: "choice", options: ["الأساسية", "البديلة"] }, SUBJECT, GRADE, TRACK, { key: "teacher", label: "اسم المعلم", type: "person" }],
  blocks: [{ t: "grid", keys: ["yr", "term", "dor", "qkind", "subject", "grade", "track", "teacher", "sign:توقيع المعلم"], cols: 1 }], notes: [],
});
const schedule = (id: string, no: number, title: string, grades: string[], extra: ExamField[] = []): ExamFormDef => ({
  id, no, title, landscape: true,
  fields: [{ key: "week", label: "بداية الأسبوع (الأحد)", type: "date", req: true }, ...extra],
  blocks: [
    { t: "matrix", key: "m", head: ["أيام الأسبوع", "الفترة"], rows: WEEK_DAYS.map((d, i) => `${d}\n{week+${i}}`), pair: ["الأولى", "الثانية"],
      cols: grades.flatMap((g, i): ExamMatrixCol[] => [{ key: `f${i}`, label: "من", group: g, type: "time" }, { key: `t${i}`, label: "إلى", group: g, type: "time" }, { key: `s${i}`, label: "المادة", group: g }]) },
    { t: "boxes", key: "sig", items: ["الوكيل", "وكيل شؤون الطلاب", "مدير المدرسة"] },
  ],
  notes: [KEEP],
});

const EXAM_CARDS: ExamFormDef[] = [
  {
    id: "curriculum_done", no: 10, title: "إقرار معلم المادة بإنهاء المقررات الدراسية في وقتها المحدد",
    fields: [{ key: "teacher", label: "معلم المادة", type: "person", req: true }, { ...DAY, label: "التاريخ" }, { key: "done", label: "الإقرار", type: "choice", options: ["أنهيت تدريس كامل المقررات الدراسية في الوقت المحدد.", "لم أنهِ تدريس كامل المقرر الدراسي لمادة"] }, { key: "left", label: "المادة التي لم يكتمل مقررها" }, { key: "why", label: "إيضاح", type: "area" }],
    blocks: [
      { t: "rows", key: "rows", index: true, min: 4, cols: [C_SUBJECT, C_GRADE, C_TRACK] },
      { t: "text", lines: ["أقر أنا المعلم / {teacher} بأنني:", "{done} {left}"] },
      { t: "area", key: "why", title: "" },
      { t: "grid", keys: ["teacher", "sign:التوقيع", "date"], cols: 3 },
    ],
    notes: ["يسلّم الإقرار للوكيل.", KEEP],
  },
  {
    id: "records_handover", no: 11, title: "متابعة تسليم المعلمين لـ (سجلات متابعة تقويم الطلبة) نهاية كل فصل دراسي", fields: [],
    blocks: [{ t: "rows", key: "rows", index: true, min: 18, cols: [{ key: "teacher", label: "اسم المعلم", type: "person" }, { key: "date", label: "التاريخ", type: "date" }, { key: "tsign", label: "توقيع المعلم", type: "sign" }, { key: "rsign", label: "توقيع المستلم", type: "sign" }, { key: "notes", label: "ملاحظات" }] }],
    notes: [KEEP],
  },
  {
    id: "paper_header", no: 12, title: "البيانات الأولية لورقة الأسئلة",
    fields: [YR, TERM, DOR, GRADE, TRACK, SUBJECT, { key: "duration", label: "الزمن" }, { key: "qcount", label: "عدد الأسئلة" }, { key: "pages", label: "عدد الأوراق" }],
    blocks: [
      { t: "grid", keys: ["yr", "term", "dor", "grade", "track", "subject", "duration", "qcount", "pages"], cols: 1 },
      { t: "grid", keys: ["sign:اسم الطالب", "sign:رقم الجلوس"], cols: 2 },
      { t: "matrix", key: "m", title: "بيان تقدير الدرجات", head: ["رقم السؤال"], rows: ["1", "2", "3", "4", "5", "6", "المجموع"], cols: [{ key: "n", label: "رقماً", group: "الدرجة المستحقة", type: "blank" }, { key: "w", label: "كتابة", group: "الدرجة المستحقة", type: "blank" }, { key: "mn", label: "الاسم", group: "المصحح", type: "blank" }, { key: "ms", label: "التوقيع", group: "المصحح", type: "blank" }, { key: "rn", label: "الاسم", group: "المراجع", type: "blank" }, { key: "rs", label: "التوقيع", group: "المراجع", type: "blank" }] },
      { t: "grid", keys: ["sign:جمعه", "sign:راجعه", "sign:الدرجة بعد المراجعة", "sign:التوقيع"], cols: 4 },
    ],
    notes: [],
  },
  envelope("env_questions", 13, "ظرف أصل الأسئلة"),
  envelope("env_answers", 14, "ظرف أصل الإجابة النموذجية"),
  {
    id: "env_students", no: 15, title: "ظرف أسئلة الطلبة",
    fields: [YR, TERM, DOR, SUBJECT, GRADE, TRACK, { ...DAY, req: false }, PERIOD, { key: "committee_no", label: "رقم اللجنة" }, { key: "count", label: "عدد طلبة اللجنة" }],
    blocks: [{ t: "grid", keys: ["yr", "term", "dor", "subject", "grade", "track", "date:day", "date", "period", "committee_no", "count"], cols: 2 }], notes: [],
  },
  {
    id: "env_papers", no: 16, title: "ظرف أوراق إجابات الطلبة",
    fields: [YR, TERM, DOR, SUBJECT, GRADE, TRACK, { ...DAY, req: false }, PERIOD, { key: "envs", label: "عدد ظروف المادة" }, { key: "envno", label: "ظرف المادة رقم" }, { key: "coms", label: "عدد اللجان" }, { key: "applicants", label: "عدد المتقدمين" }, { key: "present", label: "عدد الحاضرين" }, { key: "absent", label: "عدد الغائبين" }, { key: "total", label: "المجموع" }],
    blocks: [{ t: "grid", keys: ["yr", "term", "dor", "subject", "grade", "track", "date:day", "date", "period", "envs", "envno", "coms"], cols: 2 }, { t: "grid", keys: ["applicants", "present", "absent", "total"], cols: 4 }], notes: [],
  },
  schedule("schedule_primary", 17, "جدول الاختبارات العام للمرحلة الابتدائية", ["الصف الثالث الابتدائي", "الصف الرابع الابتدائي", "الصف الخامس الابتدائي", "الصف السادس الابتدائي"]),
  schedule("schedule_middle", 18, "جدول الاختبارات العام للمرحلة المتوسطة", ["الصف الأول المتوسط", "الصف الثاني المتوسط", "الصف الثالث المتوسط"]),
  schedule("schedule_secondary", 19, "جدول الاختبارات العام للمرحلة الثانوية (نظام المسارات)", ["السنة الأولى المشتركة", "المسار {t1}", "المسار {t2}"], [{ key: "t1", label: "المسار الأول" }, { key: "t2", label: "المسار الثاني" }]),
  card("card_needs", 20, "بطاقة تأمين الاحتياجات والإمكانيات اللازمة للاختبارات", EXAM_CARD_NEEDS),
  card("card_before", 21, "بطاقة متابعة الاستعدادات قبل الاختبارات", EXAM_CARD_BEFORE),
  {
    id: "card_during", no: 22, title: "بطاقة متابعة الأعمال أثناء الاختبارات", flow: true, fields: [],
    blocks: [{ t: "matrix", key: "m", head: ["العمل المطلوب"], rows: EXAM_CARD_DURING, cols: WEEK_DAYS.map((d, i): ExamMatrixCol => ({ key: `d${i}`, label: d, group: "مدى التنفيذ خلال أيام الاختبارات", type: "tick" })) }],
    notes: [KEEP],
  },
  card("card_after", 23, "بطاقة متابعة الأعمال بعد الاختبارات", EXAM_CARD_AFTER),
];

const errorReport = (id: string, no: number, title: string, opening: string): ExamFormDef => ({
  id, no, title, fields: [DAY, SUBJECT, GRADE, TRACK],
  blocks: [
    { t: "text", lines: [`${opening} {subject} للصف/ المستوى {grade} المسار {track} وذلك في:`] },
    { t: "rows", key: "rows", min: 7, cols: [{ key: "q", label: "السؤال رقم" }, { key: "part", label: "فقرة رقم" }, { key: "mark", label: "الدرجة" }, { key: "kind", label: "نوع الخطأ" }, { key: "action", label: "الإجراء المتخذ" }] },
    { t: "signers", key: "com", title: "لجنة التصحيح والمراجعة:", rows: [{ role: "رئيس اللجنة" }, { role: "عضواً" }, { role: "عضواً" }] },
    { t: "principal" },
  ],
  notes: ["وفق ما ورد في الفصل الرابع من أنظمة وإجراءات الاختبارات.", KEEP],
});
const SIGN_DATE = ["sign:التوقيع", "sign:التاريخ"];

const EXAM_REQUESTS: ExamFormDef[] = [
  errorReport("question_error", 43, "محضر اكتشاف خطأ في الأسئلة", "إنه في يوم {date:day} الموافق {date} تم اكتشاف خطأ في أسئلة مادة"),
  errorReport("answer_error", 44, "محضر اكتشاف خطأ في الإجابة النموذجية", "أنه في يوم {date:day} الموافق {date} تم اكتشاف خطأ في الإجابة النموذجية لمادة"),
  {
    id: "paper_review", no: 45, title: "طلب مراجعة ورقة طالب",
    fields: [STUDENT, NID, GRADE, { key: "applicant", label: "اسم مقدم الطلب" }, { key: "date", label: "تاريخ الطلب", type: "date" }],
    blocks: [
      { t: "text", lines: ["معلومات تعبأ من قبل المدرسة/ رئيس لجنة الاختبارات."] },
      { t: "grid", keys: ["student", "nid", "grade", "applicant", "sign:توقيعه", "date"], cols: 3 },
      { t: "text", lines: ["المكرم / رئيس لجنة الرصد وإخراج النتائج", "السلام عليكم ورحمة الله وبركاته", "آمل التكرم بمراجعة أوراق الطالب المذكور أعلاه حسب المواد الموضحة في الجدول أدناه وتسجيل نتيجة المراجعة."] },
      { t: "principal" },
      { t: "rows", key: "rows", title: "المواد المطلوب مراجعتها:", index: true, min: 6, cols: [C_SUBJECT, { key: "q1", label: "اختبارات قصيرة فصل 1" }, { key: "t1", label: "الفصل الدراسي الأول" }, { key: "q2", label: "اختبارات قصيرة فصل 2" }, { key: "t2", label: "الفصل الدراسي الثاني" }, { key: "result", label: "النتيجة" }, { key: "tsign", label: "توقيع المعلم", type: "sign" }] },
      { t: "boxes", key: "head", items: ["رئيس لجنة التصحيح والمراجعة"] },
    ],
    notes: ["يحفظ الأصل في ملف الطالب.", "صورة لولي أمر الطالب."],
  },
  {
    id: "grade_edit_open", no: 46, title: "تعديل درجة طالب في نظام نور (قبل إغلاق الدرجات)", landscape: true,
    fields: [{ key: "requester", label: "اسم مقدم الطلب", type: "person" }, { ...DAY, label: "التاريخ", req: false }, { key: "opinion", label: "رأي مدير المدرسة", type: "choice", options: ["الموافقة", "عدم الموافقة"] }],
    blocks: [
      { t: "text", lines: ["المكرم / مدير المدرسة", "السلام عليكم ورحمة الله وبركاته", "آمل التكرم بالموافقة على تعديل الدرجة/ الدرجات للطلبة التالية أسماؤهم، مع جزيل الشكر."] },
      { t: "rows", key: "rows", index: true, min: 6, cols: [C_SUBJECT, C_STUDENT, C_GRADE, C_TRACK, { key: "before", label: "قبل التعديل", group: "الدرجة" }, { key: "after", label: "بعد التعديل", group: "الدرجة" }, { key: "reason", label: "سبب التعديل" }, { key: "mdate", label: "تاريخ التعديل", group: "مسجل المعلومات", type: "date" }, { key: "msign", label: "التوقيع", group: "مسجل المعلومات", type: "sign" }] },
      { t: "grid", keys: ["requester", "sign:التوقيع", "date"], cols: 3 },
      { t: "choice", key: "opinion", title: "رأي مدير المدرسة/" },
      { t: "principal", dated: true },
    ],
    notes: ["يتم التعديل في المدرسة وبمشاركة المعلم المختص.", KEEP],
  },
  {
    id: "grade_edit_closed", no: 47, title: "تعديل درجة طالب في نظام نور (بعد إغلاق الدرجات)", flow: true,
    fields: [{ ...STUDENT, label: "اسم الطالب رباعياً" }, NID, GRADE, ...[0, 1, 2, 3].map((i): ExamField => ({ key: `sub${i}`, label: `المادة الدراسية (${i + 1})` })),
      { key: "reason_t", label: "إفادة معلم المادة عن أسباب التعديل", type: "area" }, { key: "teacher", label: "اسم معلم المادة", type: "person" },
      { key: "reason_h", label: "إفادة رئيس لجنة التصحيح والمراجعة بالمدرسة عن أسباب التعديل", type: "area" }, { key: "head", label: "الاسم", type: "person" },
      { key: "reason_p", label: "إفادة مدير المدرسة عن أسباب التعديل", type: "area" }, { key: "office", label: "مكتب التعليم" }, { key: "office_head", label: "الاسم" }],
    blocks: [
      { t: "grid", keys: ["student", "nid", "grade"], cols: 3 },
      { t: "matrix", key: "m", head: ["المواد الدراسية", "الدرجة"], rows: [0, 1, 2, 3].map((i) => `{sub${i}}`), pair: ["المرصودة", "المستحقة"], cols: [{ key: "p", label: "المهام الأدائية", group: "أعمال السنة/ المستوى" }, { key: "s", label: "المشاركة والتفاعل", group: "أعمال السنة/ المستوى" }, { key: "q", label: "الاختبارات القصيرة", group: "أعمال السنة/ المستوى" }, { key: "o", label: "شفهي/ عملي", group: "اختبار نهاية الفصل/ المستوى" }, { key: "w", label: "تحريري", group: "اختبار نهاية الفصل/ المستوى" }] },
      { t: "area", key: "reason_t", title: "إفادة معلم المادة عن أسباب التعديل:" },
      { t: "grid", keys: ["teacher", ...SIGN_DATE], cols: 3 },
      { t: "area", key: "reason_h", title: "إفادة رئيس لجنة التصحيح والمراجعة بالمدرسة عن أسباب التعديل:" },
      { t: "grid", keys: ["head", ...SIGN_DATE], cols: 3 },
      { t: "area", key: "reason_p", title: "إفادة مدير المدرسة عن أسباب التعديل:" },
      { t: "principal" },
      { t: "text", lines: ["## المرفقات المطلوبة:", "- صورة مصدقة من كشف درجات معلم المادة للفترة.", "- صورة مصدقة من كشف المطابقة المستخرج من نور."] },
      { t: "text", lines: ["المكرم/ إدارة تقويم التحصيل المعرفي والمهاري وفقه الله", "السلام عليكم ورحمة الله وبركاته .... وبعد:", "نأمل الموافقة على تعديل درجة الطالب وفق الجدول أعلاه، وستتم المتابعة مع مدير المدرسة لتلافي ذلك مستقبلاً.", "مدير مكتب التعليم بـ {office}"] },
      { t: "grid", keys: ["office_head", ...SIGN_DATE], cols: 3 },
    ],
    notes: ["في حال وجود خطأ لكامل الصف يرفق بيان بأسمائهم موضح فيه الدرجات قبل وبعد.", "يتم التعديل بمشاركة المعلم المختص.", KEEP],
  },
  {
    id: "absent_grade", no: 48, title: "طلب رصد درجة طالب غائب عن اختبار نهاية الفصل/ الدور الثاني بعذر في نظام نور",
    fields: [{ key: "exam", label: "الاختبار (نهاية الفصل/ الدور الثاني)", req: true }, { ...DAY, label: "التاريخ", req: false }],
    blocks: [
      { t: "text", lines: ["المكرم/ مدير إدارة تقويم التحصيل المعرفي والمهاري وفقه الله", "السلام عليكم ورحمة الله وبركاته", "تجدون برفقه بيان بدرجات الطلاب الغائبين بعذر مقبول عن اختبار {exam}", "نأمل إتاحة فتح إدخال الدرجات في نظام نور حسب الصفوف المحددة أدناه.", "ولكم تحياتي،،،"] },
      { t: "principal", dated: true },
      { t: "text", lines: ["## تعليمات:", "- خاص للطلبة من الصف الثالث الابتدائي حتى الصف الثالث المتوسط.", "- يٌجرى الاختبار البديل لاختبار الفصلين الدراسيين الأول والثاني في الأسبوع الأول من بداية الفصل الدراسي التالي لهما ولمدة أسبوع.", "- يٌجرى الاختبار البديل لاختبار الدور الثاني مع عودة المعلمين بداية العام الدراسي التالي ولمدة أسبوعين.", "- يرسل الخطاب والبيان عبر بلاغ للدعم الفني في نظام نور ــ الاختبارات ــ.", "- بعد منح الصلاحية بإدخال الدرجات في نظام نور يتم الرصد من حساب مدير المدرسة ومن صفحة بيانات الطالب يتم اختيار (لإدخال درجات الطالب) ثم (تحديد الفصل الدراسي والفترة ورصد الدرجة) واخيراً حفظ"] },
      { t: "rows", key: "rows", min: 12, cols: [{ key: "student", label: "اسم الطالب رباعياً" }, { key: "nid", label: "رقم الهوية" }, { key: "grade", label: "الصف" }, { key: "subjects", label: "المواد" }, { key: "due", label: "الدرجة المستحقة" }] },
    ],
    notes: ["يمكن إضافة بيان خارجي حسب عدد الطلبة والمواد.", "يتم التعديل بمشاركة المعلم المختص.", KEEP],
  },
];

const meeting = (id: string, no: number, title: string, lines: string[], extra: ExamField[] = []): ExamFormDef => ({
  id, no, title, flow: true,
  fields: [{ key: "date", label: "تاريخ الاجتماع", type: "date", req: true }, ...extra],
  blocks: [{ t: "text", lines }, { t: "rows", key: "rows", title: "بيان التوقيع على حضور اجتماع الاختبارات بتاريخ: {date}", index: true, min: 35, cols: [{ key: "name", label: "الاسم", type: "person" }, { key: "sign", label: "التوقيع", type: "sign" }] }],
  notes: [],
});
const EXAM_MEETINGS: ExamFormDef[] = [
  meeting("meeting_first", 1, "الاجتماع الأول للاستعداد للاختبارات", EXAM_MEETING_FIRST, [{ key: "finish", label: "موعد نهاية تدريس المناهج", type: "date" }]),
  meeting("meeting_second", 2, "الاجتماع الثاني للاستعداد للاختبارات", EXAM_MEETING_SECOND),
];

for (const form of [...EXAM_LISTS, ...EXAM_CARDS, ...EXAM_REQUESTS, ...EXAM_MEETINGS]) {
  if (!form.fields.some((f) => f.key === "yr")) form.fields.unshift({ key: "yr", label: "العام الدراسي" });
}

export const EXAM_FORM_GROUPS = [{ label: "المحاضر والتعهدات", forms: EXAM_MINUTES }, { label: "الكشوف والبيانات", forms: EXAM_LISTS }, { label: "البطاقات والأظرف والجداول", forms: EXAM_CARDS }, { label: "طلبات المراجعة وتعديل الدرجات", forms: EXAM_REQUESTS }, { label: "محاضر اجتماع الاختبارات", forms: EXAM_MEETINGS }];
export const EXAM_FORMS: ExamFormDef[] = EXAM_FORM_GROUPS.flatMap((g) => g.forms);
export const matrixKey = (block: string, row: number, col: string) => `${block}_${row}_${col}`;

export const examFormDef = (id: string | undefined) => EXAM_FORMS.find((f) => f.id === id);
export const signerKey = (block: string, row: number, part: "name" | "role" | "job" | "extra") => `${block}_${row}_${part}`;
export const BLANK = "....................";

/** قيمة حقل للعرض: التاريخ هجريًا، واليوم باسمه، والاختيارات بمربعات. */
export function examFieldText(def: ExamFormDef, values: ExamFormValues, token: string, fmt: { date: (iso: string) => string; day: (iso: string) => string }): string {
  const [ref = "", mod] = token.split(":");
  const [key = "", offset] = ref.split("+");
  const field = def.fields.find((f) => f.key === key);
  const value = addDays((values[key] ?? "").trim(), Number(offset ?? 0));
  if (field?.type === "date") return value ? (mod === "day" ? fmt.day(value) : fmt.date(value)) : BLANK;
  if (field?.type === "choice" || field?.type === "multi") {
    const picked = value.split("|");
    return (field.options ?? []).map((o) => `${picked.includes(o) ? "☑" : "☐"} ${o}`).join("    ");
  }
  return value || BLANK;
}

/** تاريخ ISO بعد عدد أيام، بحساب UTC حتى لا يتغير اليوم بتغير المنطقة الزمنية. */
export function addDays(iso: string, days: number): string {
  if (!iso || !days) return iso;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** صفوف جدول محفوظة كنص JSON؛ أي قيمة تالفة تُقرأ كجدول فارغ بدل إسقاط الشاشة. */
export function readExamRows(values: ExamFormValues, key: string): ExamRow[] {
  try {
    const parsed: unknown = JSON.parse(values[key] || "[]");
    return Array.isArray(parsed) ? parsed.filter((r) => !!r && typeof r === "object" && !Array.isArray(r)).map((r) => Object.fromEntries(Object.entries(r as Record<string, unknown>).map(([k, v]) => [k, typeof v === "string" || typeof v === "number" ? String(v) : ""]))) : [];
  } catch { return []; }
}

export const orderedExamRows = (rows: ExamRow[]) => [...rows].sort((a, b) => compareGradeLabels(a["grade"] ?? "", b["grade"] ?? ""));

export const examRowsTotal = (rows: ExamRow[], key: string) => rows.reduce((sum, r) => sum + (Number(String(r[key] ?? "").trim()) || 0), 0);

/** عدد الصفوف لكل قيمة في عمود (مثل عدد الغائبين لكل مادة) بترتيب ظهورها. */
export function examRowsTally(rows: ExamRow[], by: string): { label: string; count: number }[] {
  const out: { label: string; count: number }[] = [];
  for (const r of rows) {
    const label = (r[by] ?? "").trim();
    if (!label) continue;
    const hit = out.find((x) => x.label === label);
    if (hit) hit.count += 1; else out.push({ label, count: 1 });
  }
  return out;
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
    if (b.t === "rows") {
      const keys = b.cols.filter((c) => !["sign", "day"].includes(c.type ?? "text")).map((c) => c.key);
      const rows = readExamRows(values, b.key).map((r) => Object.fromEntries(keys.map((k) => [k, String(r[k] ?? "").trim()]))).filter((r) => Object.values(r).some(Boolean));
      out[b.key] = JSON.stringify(rows);
    }
    if (b.t === "matrix") for (let r = 0; r < b.rows.length * (b.pair?.length ?? 1); r++) for (const c of b.cols) {
      if (c.type !== "blank") out[matrixKey(b.key, r, c.key)] = (values[matrixKey(b.key, r, c.key)] ?? "").trim();
    }
    if (b.t === "boxes") b.items.forEach((_, i) => { out[signerKey(b.key, i, "name")] = (values[signerKey(b.key, i, "name")] ?? "").trim(); });
  }
  return out;
}

export const examFormSummary = (def: ExamFormDef, values: ExamFormValues) =>
  [values["student"] || values["reserve"] || values["committee"] || values["teacher"] || values["requester"] || values["exam"], values["committee_no"] && `لجنة ${values["committee_no"]}`, values["subject"], values["grade"], values["period"] && `الفترة ${values["period"]}`].filter(Boolean).join(" · ");
