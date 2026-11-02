import { successTracks, type SuccessAnalysis } from "@/lib/student-success";

export type ParentCardDraft = { goal: string; tasks: string[]; completed: boolean[]; encouragement: string; followup: string; kind?: "excellence"; teacherName?: string; parentPhone?: string };
export function singleCardTeacher(value: string): string { return value.split(/[،,;؛\n]/).map(v => v.trim()).find(Boolean) ?? ''; }
export const MOTIVATION = ["تميّزك اليوم بداية لقممٍ أعلى غدًا.", "فخورون بك… واصل تألّقك.", "نجمٌ لامع، ومستقبلٌ أجمل ينتظرك.", "إتقانك يستحق الاحتفاء… والقادم أروع.", "اجتهادك صنع تميّزك، فاستمر على القمة."];
export function excellenceCard(): ParentCardDraft { return { kind: "excellence", goal: "المحافظة على الإتقان والتقدم المستمر في الأداء", tasks: ["مراجعة ذكية: استرجع أهم أفكار الدرس دون النظر للكتاب ثم تحقق من إجابتك.", "سؤال مبدع: اقترح سؤالًا جديدًا حول ما تعلمته وناقشه مع معلمك.", "شارك نجاحك: اشرح فكرة أتقنتها لأسرتك بأسلوبك."], completed: [false, false, false], encouragement: MOTIVATION[0] ?? "", followup: "" }; }
export function excellenceMessage(name: string, school: string, encouragement: string): string { return `ولي أمر الطالب ${name} المحترم،\nيسعدنا في ${school || "المدرسة"} أن نهنئكم بتفوق ابنكم وتميّزه في نتائج الاختبارات 🌟\n${encouragement}\nشكرًا لدعمكم المستمر، ونتطلع لمزيد من التألق.\nوكيل المدرسة / سلطان الخيبري`; }
export type CardApproval = { teacher_name: string; signature: string; approved_at: string; snapshot_key: string };
export function cardSnapshot(plan: { id: string; skills: string; end: string }, name: string, draft: ParentCardDraft, measurement: ReturnType<typeof studentMeasurement>, max: number, info: { subject: string; grade?: string; school?: string; teacher?: string }): string {
  if (draft.kind === "excellence") return JSON.stringify({ kind: draft.kind, base: cardSnapshot(plan, name, { goal: draft.goal, tasks: draft.tasks, completed: draft.completed, encouragement: draft.encouragement, followup: draft.followup }, measurement, max, info) });
  return JSON.stringify({ plan: plan.id, skills: plan.skills, end: plan.end, name, goal: draft.goal, tasks: draft.tasks, completed: draft.completed, encouragement: draft.encouragement, followup: draft.followup, measurement, max, subject: info.subject, grade: info.grade ?? "", school: info.school ?? "", teacher: info.teacher ?? "" });
}
export function canShareCard(approval: CardApproval | null, snapshot: string) { return Boolean(approval?.signature && approval.snapshot_key === snapshot); }
export function proposedCard(skills: string, followup: string): ParentCardDraft {
  return { goal: skills, followup, tasks: [
    `محقق الفكرة: راجع مثالًا من تدريبات المعلم حول «${skills || "المهارة المستهدفة"}» وحدّد الفكرة الأساسية.`,
    "المعلم الصغير: اشرح لأسرتك خطوات مثال من تدريبات المعلم بأسلوبك.",
    "تحدّي المحاولة: حل تدريبًا مشابهًا من الخطة، ثم راجع الخطوات ودوّن سؤالًا للمعلم.",
  ], completed: [false, false, false], encouragement: "كل محاولة تقرّبك من هدفك؛ نعتز بجهدك ونثق بقدرتك على التعلّم." };
}
export function studentMeasurement(students: { n: string; c: string; score: number | null }[], name: string, post: Record<string, number | null>, max: number) {
  const matches = students.filter((s) => s.n === name);
  const valid = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && max > 0 && n >= 0 && n <= max;
  const student = matches.length === 1 ? matches[0] : undefined;
  const before = valid(student?.score) ? student.score : null;
  const after = student && valid(post[name]) ? post[name] : null;
  return { section: student?.c ?? "", ambiguous: matches.length > 1, before, after,
    delta: before !== null && after !== null ? Math.round((after - before) / max * 1000) / 10 : null };
}
/** Automatic card progress: actual tests only, scoped to the anchor's student and academic context. */
export function automaticCardMeasurement(analyses: SuccessAnalysis[], analysisId: string, name: string, section?: string, excellence = false) {
  const normalizedName = name.trim().replace(/\s+/g, " ");
  const candidates = successTracks(analyses).filter(t => t.name === normalizedName && (section === undefined || t.section === section) && t.points.some(p => p.aid === analysisId));
  const track = candidates.length === 1 ? candidates[0] : undefined;
  const empty = { section: section ?? "", ambiguous: candidates.length > 1 || Boolean(track?.ambiguous), before: null, after: null, delta: null, beforeMax: null, afterMax: null, beforeLabel: "", afterLabel: "", beforeDate: "", afterDate: "", testCount: 0, total: null as number | null, totalMax: null as number | null };
  if (!track || track.ambiguous) return empty;
  const anchorIndex = track.points.findIndex(p => p.aid === analysisId);
  const points = excellence ? track.points : track.points.slice(anchorIndex);
  const first = points[0]; const last = points.length > 1 ? points.at(-1) : undefined;
  if (!first) return empty;
  return { section: track.section, ambiguous: false, before: first.score, after: last?.score ?? null,
    delta: last ? Math.round((last.pct - first.pct) * 10) / 10 : null,
    beforeMax: first.max, afterMax: last?.max ?? null, beforeLabel: first.label, afterLabel: last?.label ?? "",
    beforeDate: first.date.slice(0, 10), afterDate: last?.date.slice(0, 10) ?? "", testCount: points.length,
    total: Math.round(points.reduce((n, p) => n + p.score, 0) * 1000) / 1000, totalMax: Math.round(points.reduce((n, p) => n + p.max, 0) * 1000) / 1000 };
}
export function parentMessage(name: string, subject: string, draft: ParentCardDraft) {
  return [`ولي أمر الطالب ${name}، السلام عليكم ورحمة الله وبركاته.`, `بطاقة ${draft.kind === "excellence" ? "تحفيز وتميّز" : "دعم التعلّم"}${subject ? ` في ${subject}` : ""}.`, `هدفنا: ${draft.goal}`, "تحدّي هذا الأسبوع:", ...draft.tasks.filter((t) => t.trim()).map((t, i) => `${i + 1}. ${t}`), draft.followup ? `موعد المتابعة: ${draft.followup}` : "", draft.encouragement, "شكرًا لشراكتكم في دعم تعلّم ابنكم."].filter(Boolean).join("\n");
}
export function mayShareParentCard(kind: ParentCardDraft["kind"], approval: CardApproval | null, snapshot: string) { return kind === "excellence" || canShareCard(approval, snapshot); }

/** Normalizes a Saudi/international mobile to wa.me digits (e.g. 0551234567 → 966551234567). */
export function waPhone(raw: string): string | null { let d = raw.replace(/[٠-٩]/g, c => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/\D/g, ""); if (d.startsWith("00")) d = d.slice(2); if (d.startsWith("05") && d.length === 10) d = "966" + d.slice(1); if (d.startsWith("5") && d.length === 9) d = "966" + d; return d.length >= 11 && d.length <= 15 ? d : null; }

/** Supportive parent message for a student struggling in one or more subjects (uses measured percentages only). */
export function strugglingMessage(name: string, school: string, subjects: { subject: string; pct: number; change: number | null }[]): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  const lines = subjects.map((s) => `• ${s.subject}: ${r(s.pct)}٪${s.change == null ? "" : s.change > 0 ? ` (تحسّن ${r(s.change)} 👏)` : s.change < 0 ? ` (تراجع ${r(-s.change)})` : ""}`);
  const improving = subjects.some((s) => (s.change ?? 0) > 0);
  return [`ولي أمر الطالب ${name} المحترم،`, `نطمئنكم أن ابنكم محل اهتمامنا في ${school || "المدرسة"} 🤝، ونودّ مشاركتكم مستواه الحالي في المواد التالية التي يحتاج فيها إلى دعم إضافي:`, ...lines, improving ? "بدأت بوادر التحسّن تظهر، والتحسّن مستمر بإذن الله 🌱" : "الفرصة ما زالت كبيرة، والتحسّن مستمر بإذن الله 🌱", "نوصي بـ: متابعة يومية قصيرة للواجبات، مراجعة ١٥ دقيقة للمادة، تشجيعه على كل تقدم صغير، والتواصل مع معلم المادة.", "معًا نصنع الفرق ✨", "وكيل المدرسة"].join("\n");
}
