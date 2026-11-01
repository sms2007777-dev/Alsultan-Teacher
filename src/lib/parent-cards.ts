export type ParentCardDraft = { goal: string; tasks: string[]; completed: boolean[]; encouragement: string; followup: string };
export type CardApproval = { teacher_name: string; signature: string; approved_at: string; snapshot_key: string };
export function cardSnapshot(plan: { id: string; skills: string; end: string }, name: string, draft: ParentCardDraft, measurement: ReturnType<typeof studentMeasurement>, max: number, info: { subject: string; grade?: string; school?: string; teacher?: string }) {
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
export function parentMessage(name: string, subject: string, draft: ParentCardDraft) {
  return [`ولي أمر الطالب ${name}، السلام عليكم ورحمة الله وبركاته.`, `بطاقة دعم التعلّم${subject ? ` في ${subject}` : ""}.`, `هدفنا: ${draft.goal}`, "تحدّي هذا الأسبوع:", ...draft.tasks.filter((t) => t.trim()).map((t, i) => `${i + 1}. ${t}`), draft.followup ? `موعد المتابعة: ${draft.followup}` : "", draft.encouragement, "شكرًا لشراكتكم في دعم تعلّم ابنكم."].filter(Boolean).join("\n");
}