import { testTimetable, type BuilderCard, type BuilderRelation, type BuilderRules, type BuilderSlot, type Conflict, type Unavailable } from "./timetable-builder";
import { fairnessReport, type FairnessLimits, type FairnessTeacher, EMPTY_FAIRNESS_LIMITS } from "./timetable-fairness";

export type AuditSeverity = "critical" | "warning" | "fairness";
export type TimetableAuditIssue = Conflict & {
  id: string;
  severity: AuditSeverity;
  title: string;
  teacherId?: string;
};
export type TimetableAudit = {
  score: number;
  ready: boolean;
  issues: TimetableAuditIssue[];
  critical: TimetableAuditIssue[];
  warnings: TimetableAuditIssue[];
  fairness: TimetableAuditIssue[];
  passedChecks: string[];
  totalChecks: number;
};

const criticalKinds = new Set(["teacher", "section", "unavailable", "room", "subject_capacity", "subject_shared", "unplaced", "quota", "daily"]);
const rank: Record<AuditSeverity, number> = { critical: 0, warning: 1, fairness: 2 };

export function auditSeverity(issue: Conflict): AuditSeverity {
  if (criticalKinds.has(issue.kind) || (issue.kind === "relation" && issue.strength === "required")) return "critical";
  if (issue.kind === "gaps") return "fairness";
  return "warning";
}

export function auditTitle(issue: Conflict, severity = auditSeverity(issue), sharedRoom = false): string {
  if (severity === "fairness") return "ملاحظة عدالة";
  if (issue.kind === "teacher") return "خطأ حرج · تعارض معلم";
  if (issue.kind === "section") return "خطأ حرج · تعارض فصل";
  if (issue.kind === "subject_capacity") return "خطأ حرج · سعة المادة";
  if (issue.kind === "subject_shared") return "خطأ حرج · الحصص المشتركة";
  if (issue.kind === "room") return "خطأ حرج · تعارض قاعة";
  if (issue.kind === "unavailable") return "خطأ حرج · وقت غير متاح";
  if (issue.kind === "unplaced") return "خطأ حرج · حصص ناقصة";
  if (issue.kind === "quota" || issue.kind === "daily") return "خطأ حرج · نصاب مخالف";
  if (issue.kind === "relation" && issue.strength === "required") return "خطأ حرج · علاقة إلزامية";
  if (issue.kind === "relation" && sharedRoom) return "تحذير · قاعة مشتركة";
  if (issue.kind === "relation") return "تحذير · علاقة بين بطاقات";
  if (issue.kind === "consecutive") return "تحذير · حصص متتالية";
  if (issue.kind === "subject_daily") return "تحذير · تكرار مادة";
  if (issue.kind === "undesirable") return "تحذير · موقع غير مفضل";
  return "تحذير";
}

export function qualityScore(critical: number, warnings: number, fairness: number) {
  return Math.max(0, Math.min(100, Math.round(100 - critical * 4 - warnings - fairness * 0.5)));
}

/** فحص موحد للاختبار والطباعة والتصدير والاعتماد؛ العدالة لا تمنع الجاهزية وحدها. */
export function buildTimetableAudit(options: {
  cards: BuilderCard[];
  slots: BuilderSlot[];
  rules: BuilderRules;
  unavailable: Unavailable;
  relations?: BuilderRelation[];
  teachers?: FairnessTeacher[];
  fairnessLimits?: FairnessLimits;
  names?: { card: (id: string) => string };
  extraCritical?: Conflict[];
}): TimetableAudit {
  const { cards, slots, rules, unavailable, teachers = [], fairnessLimits = EMPTY_FAIRNESS_LIMITS } = options;
  const relations = options.relations ?? [];
  const names = options.names ?? { card: (id: string) => id };
  const raw = [...testTimetable(cards, slots, rules, unavailable, names, relations), ...(options.extraCritical ?? [])];
  const mapped: TimetableAuditIssue[] = raw.map((issue, index) => {
    const severity = options.extraCritical?.includes(issue) ? "critical" : auditSeverity(issue);
    const sharedRoom = relations.some((relation) => relation.id === issue.relationId && relation.kind === "shared_room");
    return { ...issue, id: `${severity}-${index}-${issue.kind}`, severity, title: auditTitle(issue, severity, sharedRoom) };
  });
  const report = fairnessReport(cards, slots, teachers, rules, fairnessLimits);
  report.rows.filter((row) => row.evaluation !== "عادل").forEach((row, index) => {
    const ownSlot = slots.find((slot) => (slot.tt_teacher_id ?? cards.find((card) => card.id === slot.card_id)?.teacher) === row.teacherId);
    const details = row.violations.length ? row.violations.join("؛ ") : `تقييمه ${row.evaluation}؛ الأولى ${row.first}، السادسة ${row.sixth}، السابعة ${row.seventh}، والفارغة ${row.gaps}`;
    mapped.push({
      id: `fairness-report-${index}-${row.teacherId}`, kind: "gaps", severity: "fairness", title: "ملاحظة عدالة",
      message: `${row.teacherName}: ${details}`, ...(ownSlot ? { cardId: ownSlot.card_id, day: ownSlot.day, period: ownSlot.period } : {}), teacherId: row.teacherId,
    });
  });
  mapped.sort((a, b) => rank[a.severity] - rank[b.severity] || (a.day ?? 99) - (b.day ?? 99) || (a.period ?? 99) - (b.period ?? 99));
  const critical = mapped.filter((issue) => issue.severity === "critical");
  const warnings = mapped.filter((issue) => issue.severity === "warning");
  const fairness = mapped.filter((issue) => issue.severity === "fairness");
  const checks: { label: string; ok: boolean }[] = [
    ...(Object.values(rules.subjectConcurrency ?? {}).some(r => r.capacity != null || r.sharedDaily != null || Object.keys(r.days).length) ? [{ label: "سعة المواد والحصص المشتركة ضمن الحدود", ok: !mapped.some(issue => ["subject_capacity", "subject_shared"].includes(issue.kind)) }] : []),
    { label: "لا تعارض بين المعلمين", ok: !mapped.some((issue) => issue.kind === "teacher") },
    { label: "لا تعارض بين الفصول والمجموعات", ok: !mapped.some((issue) => issue.kind === "section") },
    { label: "القاعات ضمن السعة", ok: !mapped.some((issue) => issue.kind === "room") },
    { label: "أوقات التوفر محترمة", ok: !mapped.some((issue) => issue.kind === "unavailable") },
    { label: "نصاب البطاقات والحدود اليومية مكتمل", ok: !mapped.some((issue) => ["unplaced", "quota", "daily"].includes(issue.kind)) },
    { label: "الحصص المتتالية وتكرار المواد ضمن الحدود", ok: !mapped.some((issue) => ["consecutive", "subject_daily"].includes(issue.kind)) },
    { label: "العلاقات بين البطاقات محترمة", ok: !mapped.some((issue) => issue.kind === "relation") },
    { label: "ميزان العدالة والفراغات بلا ملاحظات", ok: fairness.length === 0 },
  ];
  return {
    score: qualityScore(critical.length, warnings.length, fairness.length), ready: critical.length === 0,
    issues: mapped, critical, warnings, fairness,
    passedChecks: checks.filter((check) => check.ok).map((check) => check.label), totalChecks: checks.length,
  };
}
