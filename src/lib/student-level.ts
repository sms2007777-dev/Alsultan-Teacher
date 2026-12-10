import { gradeRank } from "./grade-order";
import { explicitPeriod, inferredPeriodicPeriods } from "./results-progress";

export const STUDENT_LEVEL_REMEDIAL_NOTE = "عزيزي ولي الأمر، يحتاج ابنكم إلى متابعة تعليمية ودعم إضافي، ونأمل منكم متابعة تنفيذ الخطة العلاجية بالتنسيق مع معلم المادة؛ للإسهام في تحسين مستواه الدراسي ورفع نواتج تعلمه";
export const STUDENT_LEVEL_OFFICIAL_NOTE = "هذه البطاقة مخصصة للاطلاع على مستوى الطالب ونتائجه في الاختبارات المرصودة بالمنصة، ولا تُغني عن الرجوع إلى نظام نور؛ حيث يُعد نظام نور المصدر الرسمي والمعتمد للنتائج والدرجات النهائية";

export type StudentLevelContact = { source_key: string | null; student_name: string; grade: string; phone?: string };
export type StudentLevelPlan = { student_name: string; subject: string };
export type StudentLevelAnalysis = {
  id: string; title: string; subject: string; grade: string; section: string; exam_type: string;
  exam_date: string | null; max_score: number; created_at: string; updated_at?: string | null;
  students: { name: string; score: number | null; unclear?: boolean }[];
  wizard: null | {
    info?: { year?: string; term?: string; period?: string; school?: string; region?: string };
    set?: { mode?: "single" | "compare"; max?: number; count?: number; t1?: string; t2?: string };
    classes?: { name: string; st: { n: string; a: number | null; b: number | null }[] }[];
    plans?: { type: string; status?: string; students: string[] }[];
  };
};
export type StudentLevelSubject = { subject: string; score: number | null; max: number; remedial: boolean };
export type StudentLevelScope = {
  key: string; label: string; subjects: StudentLevelSubject[]; total: number; totalMax: number;
  percentage: number | null; level: string; remedialSubjects: string[]; warnings: string[];
};
export type StudentLevelCard = {
  key: string; name: string; studentNumber: string; grade: string; scopes: StudentLevelScope[];
};
export type StudentLevelPayload = {
  schoolName: string; dept: string; cards: StudentLevelCard[];
  stats: { students: number; withResults: number; withoutResults: number };
};

export function normalizeStudentName(value: string): string {
  return value.replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/[^\u0600-\u06FFa-zA-Z ]/g, " ").replace(/\s+/g, " ").trim();
}

export function maskStudentNumber(sourceKey: string | null): string {
  const id = sourceKey?.startsWith("import-student:") ? sourceKey.slice("import-student:".length) : "";
  return id ? `${"•".repeat(Math.max(4, Math.min(8, id.length - 4)))}${id.slice(-4)}` : "غير مسجل";
}

function sectionCode(value: string): string {
  const arabicDigits = "٠١٢٣٤٥٦٧٨٩";
  const normalized = value.replace(/[٠-٩]/g, d => String(arabicDigits.indexOf(d))).replace(/[أإآ]/g, "ا").trim();
  const part = normalized.includes("/") ? normalized.split("/").at(-1)!.trim() : normalized.split(/\s+/).at(-1) ?? "";
  if (part === "الكل") return "all";
  const letters: Record<string, string> = { ا: "1", ب: "2", ج: "3", د: "4", ه: "5", هـ: "5", و: "6" };
  return letters[part] ?? part.replace(/^الفصل\s*/, "");
}

function periodName(period: string): string {
  return period === "p1" ? "الفترة الأولى" : period === "p2" ? "الفترة الثانية" : period === "final" ? "الاختبار النهائي" : "";
}

function identityName(value: string): string {
  // Only orthographic differences, never a shortened or approximate name.
  return normalizeStudentName(value).split(" ").filter(word => word !== "بن" && word !== "ابن").join("");
}

function sameGrade(left: string, right: string): boolean {
  const l = gradeRank(left), r = gradeRank(right);
  return l !== 99 && r !== 99 ? l === r : normalizeStudentName(left) === normalizeStudentName(right);
}

function specificSection(value: string): string | null {
  const code = sectionCode(value);
  return /^[1-9]\d*$/.test(code) ? code : null;
}

type Entry = {
  analysisId: string; name: string; grade: string; section: string; subject: string; score: number | null; max: number;
  scopeKey: string; scopeLabel: string; order: string; remedial: boolean;
};

function entriesForAnalysis(a: StudentLevelAnalysis, inferredPeriod?: string): Entry[] {
  const w = a.wizard;
  const max = Number(w?.set?.max ?? a.max_score);
  if (!Number.isFinite(max) || max <= 0) return [];
  const year = String(w?.info?.year ?? "").trim();
  const term = String(w?.info?.term ?? "").trim();
  const period = String(w?.info?.period ?? "") || explicitPeriod(`${a.exam_type} ${a.title}`) || inferredPeriod || "other";
  const mode = w?.set?.mode === "compare" ? "compare" : "single";
  const rows = w?.classes?.length
    ? w.classes.slice(0, Math.max(0, Number(w.set?.count ?? w.classes.length))).flatMap(c => c.st.map(s => ({ name: s.n, section: c.name, a: s.a, b: s.b, unclear: false })))
    : a.students.map(s => ({ name: s.name, section: a.section, a: s.score, b: null as number | null, unclear: s.unclear ?? false }));
  const plans = (w?.plans ?? []).filter(p => p.type === "rem" && p.status !== "done");
  const order = a.updated_at || a.created_at || a.exam_date || "";
  return rows.flatMap(row => {
    const tests = mode === "compare"
      ? [{ score: row.a, test: w?.set?.t1 || "الاختبار الأول" }, { score: row.b, test: w?.set?.t2 || "الاختبار الثاني" }]
      : [{ score: row.a, test: a.exam_type || a.title || "الاختبار" }];
    return tests.map(t => {
      const pName = periodName(period);
      const label = [...new Set([year, term, pName, t.test].filter(Boolean))].join(" · ");
      const valid = !row.unclear && typeof t.score === "number" && Number.isFinite(t.score) && t.score >= 0 && t.score <= max;
      return {
        analysisId: a.id, name: row.name, grade: a.grade, section: row.section, subject: a.subject || "المادة غير محددة",
        score: valid ? t.score : null, max, scopeKey: JSON.stringify([year, term, period, t.test]),
        scopeLabel: label || "النتائج المرصودة", order,
        remedial: plans.some(p => p.students.some(name => normalizeStudentName(name) === normalizeStudentName(row.name))),
      };
    });
  });
}

export function achievementLevel(percentage: number | null): string {
  if (percentage === null) return "غير مكتمل";
  if (percentage >= 90) return "ممتاز";
  if (percentage >= 80) return "جيد جدًا";
  if (percentage >= 70) return "جيد";
  if (percentage >= 50) return "مقبول";
  return "دون حد النجاح";
}

export function buildStudentLevelPayload(
  contacts: StudentLevelContact[], analyses: StudentLevelAnalysis[], plans: StudentLevelPlan[],
  school: { school_name?: string | null; print_school?: string | null; print_dept?: string | null; edu_dept?: string | null } | null,
  identityContacts: StudentLevelContact[] = contacts,
): StudentLevelPayload {
  const unique = new Map<string, StudentLevelContact>();
  for (const contact of contacts) {
    const name = contact.student_name.trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = contact.source_key || `${normalizeStudentName(name)}|${contact.grade}`;
    if (!unique.has(key)) unique.set(key, { ...contact, student_name: name });
  }
  const sortedContacts = [...unique.values()].sort((a, b) => a.student_name.localeCompare(b.student_name, "ar") || a.grade.localeCompare(b.grade, "ar"));
  const nameCounts = new Map<string, number>();
  const directoryIdentities = new Map<string, StudentLevelContact>();
  identityContacts.forEach(c => directoryIdentities.set(c.source_key || `${normalizeStudentName(c.student_name)}|${c.grade}`, c));
  directoryIdentities.forEach(c => nameCounts.set(normalizeStudentName(c.student_name), (nameCounts.get(normalizeStudentName(c.student_name)) ?? 0) + 1));
  const inferred = inferredPeriodicPeriods(analyses);
  const entries = analyses.flatMap(a => entriesForAnalysis(a, inferred.get(a.id)));
  const byName = new Map<string, Entry[]>();
  const byIdentity = new Map<string, Entry[]>();
  for (const entry of entries) {
    const name = normalizeStudentName(entry.name);
    if (!name) continue;
    byName.set(name, [...(byName.get(name) ?? []), entry]);
    const identity = identityName(entry.name);
    byIdentity.set(identity, [...(byIdentity.get(identity) ?? []), entry]);
  }
  const fallbackAnalysis = analyses.find(a => a.wizard?.info?.school || a.wizard?.info?.region);
  const cards = sortedContacts.map((contact): StudentLevelCard => {
    const normalized = normalizeStudentName(contact.student_name);
    const compatible = (e: Entry) => sameGrade(contact.grade, e.grade)
      && !(specificSection(contact.grade) && specificSection(e.section) && specificSection(contact.grade) !== specificSection(e.section));
    let candidates = (byName.get(normalized) ?? []).filter(compatible);
    const identity = identityName(contact.student_name);
    const owners = [...directoryIdentities.values()].filter(c => identityName(c.student_name) === identity && sameGrade(c.grade, contact.grade));
    const alternatives = (byIdentity.get(identity) ?? []).filter(compatible);
    const sourceNames = new Map<string, Set<string>>();
    for (const e of alternatives) {
      const names = sourceNames.get(e.analysisId) ?? new Set<string>();
      names.add(normalizeStudentName(e.name));
      sourceNames.set(e.analysisId, names);
    }
    // Aliases may vary across subjects, but never merge competing students in one analysis.
    if (owners.length === 1) candidates = [...new Set([...candidates, ...alternatives.filter(e => sourceNames.get(e.analysisId)?.size === 1)])];
    const selected = new Map<string, { entry: Entry | null; ambiguous: boolean }>();
    const groups = new Map<string, Entry[]>();
    for (const entry of candidates) {
      const key = JSON.stringify([entry.analysisId, entry.scopeKey, entry.subject]);
      groups.set(key, [...(groups.get(key) ?? []), entry]);
    }
    for (const group of groups.values()) {
      const first = group[0]!;
      let matches = group;
      if (group.length > 1) {
        const code = sectionCode(contact.grade);
        const sectionMatches = group.filter(e => sectionCode(e.section) === code && code !== "all");
        if (sectionMatches.length === 1) matches = sectionMatches;
      }
      const key = JSON.stringify([first.scopeKey, first.scopeLabel, first.subject]);
      const previous = selected.get(key);
      if (!previous || first.order > (previous.entry?.order ?? "")) selected.set(key, { entry: matches.length === 1 ? matches[0]! : null, ambiguous: matches.length !== 1 });
    }
    const scopeGroups = new Map<string, { label: string; order: string; values: { subject: string; entry: Entry | null; ambiguous: boolean }[] }>();
    for (const [compound, value] of selected) {
      const [scopeKey, label, subject] = JSON.parse(compound) as [string, string, string];
      const old = scopeGroups.get(scopeKey) ?? { label, order: "", values: [] };
      old.values.push({ subject, ...value });
      old.order = (value.entry?.order ?? "") > old.order ? value.entry?.order ?? old.order : old.order;
      scopeGroups.set(scopeKey, old);
    }
    const standalone = plans.filter(p => nameCounts.get(normalized) === 1 && normalizeStudentName(p.student_name) === normalized);
    const scopes: StudentLevelScope[] = [...scopeGroups.entries()].map(([key, group]) => {
      const subjects: StudentLevelSubject[] = group.values.filter(v => v.entry && !v.ambiguous).map(v => ({
        subject: v.subject, score: v.entry!.score, max: v.entry!.max, remedial: v.entry!.remedial,
      })).sort((a, b) => a.subject.localeCompare(b.subject, "ar"));
      const total = Math.round(subjects.reduce((sum, s) => sum + (s.score ?? 0), 0) * 100) / 100;
      const totalMax = Math.round(subjects.reduce((sum, s) => sum + s.max, 0) * 100) / 100;
      const complete = subjects.length > 0 && subjects.every(s => s.score !== null);
      const percentage = complete && totalMax > 0 ? Math.round(total / totalMax * 1000) / 10 : null;
      const remedialSubjects = [...new Set([
        ...subjects.filter(s => s.remedial).map(s => s.subject),
        ...standalone.map(p => p.subject.trim() || "المادة غير محددة في الخطة"),
      ])].sort((a, b) => a.localeCompare(b, "ar"));
      const warnings = group.values.filter(v => v.ambiguous).map(v => `تعذر تأكيد نتيجة مادة ${v.subject} بسبب تكرار الاسم أو اختلاف الفصل؛ راجع البيانات قبل عرضها.`);
      return { key, label: group.label, subjects, total, totalMax, percentage, level: achievementLevel(percentage), remedialSubjects, warnings };
    }).filter(s => s.subjects.length > 0 || s.warnings.length > 0)
      .sort((a, b) => (scopeGroups.get(b.key)?.order ?? "").localeCompare(scopeGroups.get(a.key)?.order ?? "") || b.label.localeCompare(a.label, "ar"));
    return { key: `name:${normalized}|${contact.grade}`, name: contact.student_name, studentNumber: maskStudentNumber(contact.source_key), grade: contact.grade || "غير محدد", scopes };
  });
  const withResults = cards.filter(c => c.scopes.some(s => s.subjects.length > 0)).length;
  return {
    schoolName: school?.print_school || school?.school_name || fallbackAnalysis?.wizard?.info?.school || "مدرسة طارق بن زياد",
    dept: school?.print_dept || school?.edu_dept || fallbackAnalysis?.wizard?.info?.region || "الإدارة العامة للتعليم بالمنطقة الشرقية",
    cards, stats: { students: cards.length, withResults, withoutResults: cards.length - withResults },
  };
}
