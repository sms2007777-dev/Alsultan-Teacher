import { COMMITTEE_FILE_TEXTS } from "@/lib/exam-file-texts";
export const COMMITTEES = ["لجنة التحصيل الدراسي", "لجنة التحكم والضبط", "لجنة التصحيح والمراجعة", "لجنة الإشراف والملاحظة", "لجنة الرصد وإخراج النتائج", "لجان التصحيح والمراجعة وفقًا للتخصص"] as const;
export const MEMBER_ROLES = ["رئيس", "نائب الرئيس", "مقرر", "عضو"] as const;
export type CommitteeMember = { name: string; work: string; capacity: string };
export type CommitteeDecision = { committee: string; phrase: string; tasks: string; principal: string; members: CommitteeMember[] };
export type ExamRecord = { id: string; kind: string; data: Record<string, string>; created_at: string };
export type CommitteePerson = { name: string; works: string[] };
export type DirectorySource = { name: string; work: string };
export const personKey = (name: string) => name.trim().replace(/\s+/g, " ");

export function committeeDirectory(sources: DirectorySource[]): CommitteePerson[] {
  const map = new Map<string, CommitteePerson>();
  for (const source of sources) {
    const name = personKey(source.name), work = source.work.trim();
    if (!name) continue;
    const person = map.get(name) ?? { name, works: [] };
    if (work && !person.works.includes(work)) person.works.push(work);
    map.set(name, person);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

export function assignmentWork(category: string, task: string): string {
  if (category === "وكيل" && task.includes("الشؤون التعليمية")) return "وكيل الشؤون التعليمية";
  if (category === "وكيل" && /شؤون الطلاب|الشؤون الطلابية/.test(task)) return "وكيل شؤون الطلاب";
  if (category === "موجه طلابي") return "الموجه الطلابي";
  return category.trim();
}

export function readDecision(data: Record<string, string>): CommitteeDecision {
  let members: CommitteeMember[] = [];
  try {
    const parsed: unknown = JSON.parse(data["members"] || "[]");
    if (Array.isArray(parsed)) members = parsed.filter((m): m is CommitteeMember => !!m && typeof m.name === "string" && typeof m.work === "string" && typeof m.capacity === "string");
  } catch { /* Keep other fields readable if old JSON is malformed. */ }
  return { committee: data["committee"] ?? "", phrase: data["phrase"] ?? "", tasks: data["tasks"] ?? "", principal: data["principal"] ?? "", members };
}

export function decisionData(decision: CommitteeDecision): Record<string, string> {
  return { record_type: "decision", committee: decision.committee.trim(), phrase: decision.phrase, tasks: decision.tasks, principal: decision.principal, members: JSON.stringify(decision.members) };
}

export function validateDecision(decision: CommitteeDecision): string | null {
  if (!decision.committee.trim()) return "اختر اللجنة أو اكتب اسمها";
  if (!decision.phrase.trim()) return "اكتب عبارة القرار";
  if (!decision.members.length) return "أضف أعضاء اللجنة";
  if (decision.members.some((m) => !m.name.trim() || !m.work.trim() || !MEMBER_ROLES.some((r) => r === m.capacity))) return "أكمل الاسم والعمل والصفة لكل عضو";
  if (new Set(decision.members.map((m) => personKey(m.name))).size !== decision.members.length) return "لا يمكن تكرار الشخص في اللجنة نفسها";
  if (!decision.tasks.trim()) return "الصق مهام اللجنة";
  return null;
}
/** عبارة القرار ومهام اللجنة كما وردت في ملف أعمال الاختبارات، أو null للجنة غير واردة فيه. */
export const committeeFileText = (name: string) => COMMITTEE_FILE_TEXTS[name.trim()] ?? null;
