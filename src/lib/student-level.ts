import { gradeRank, unifiedClassName } from "./grade-order";
import { explicitPeriod, inferredPeriodicPeriods } from "./results-progress";
import { resultDirectoryName } from "./results-distribution-names";

export const STUDENT_LEVEL_REMEDIAL_NOTE = "عزيزي ولي الأمر، يحتاج ابنكم إلى متابعة تعليمية ودعم إضافي، ونأمل منكم متابعة تنفيذ الخطة العلاجية بالتنسيق مع معلم المادة؛ للإسهام في تحسين مستواه الدراسي ورفع نواتج تعلمه";
export const STUDENT_LEVEL_OFFICIAL_NOTE = "هذه البطاقة مخصصة للاطلاع على مستوى الطالب ونتائجه في الاختبارات المرصودة بالمنصة، ولا تُغني عن الرجوع إلى نظام نور؛ حيث يُعد نظام نور المصدر الرسمي والمعتمد للنتائج والدرجات النهائية";

export type StudentLevelContact = { source_key: string | null; student_name: string; grade: string; phone?: string; result_links?: { analysis_id: string; name: string; grade: string }[] };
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
    distribution?: { matches?: { sourceName: string; name: string; studentId: string; grade: string }[] };
  };
};
export type StudentLevelPeriodScore = { score: number | null; max: number };
export type StudentLevelPeriodSummary = { total: number; totalMax: number; percentage: number | null };
export type StudentLevelSubject = {
  subject: string; score: number | null; max: number; remedial: boolean;
  p1?: StudentLevelPeriodScore | null; p2?: StudentLevelPeriodScore | null; periodAverage?: number | null; periodAverageMax?: number | null;
};
export type StudentLevelScope = {
  key: string; label: string; kind: "periodic" | "exam"; subjects: StudentLevelSubject[]; total: number; totalMax: number;
  percentage: number | null; level: string; remedialSubjects: string[]; warnings: string[];
  p1Summary: StudentLevelPeriodSummary | null; p2Summary: StudentLevelPeriodSummary | null; periodAverage: number | null;
  /** مجموع معدلات المواد ومجموع نهاياتها؛ periodAverage هي نسبتهما المئوية. */
  periodAverageTotal: number | null; periodAverageMax: number | null;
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
  const part = /[\/\-]/.test(normalized) ? normalized.split(/[\/\-]/).at(-1)!.trim() : normalized.split(/\s+/).at(-1) ?? "";
  if (part === "الكل") return "all";
  const letters: Record<string, string> = { ا: "1", ب: "2", ج: "3", د: "4", ه: "5", هـ: "5", و: "6" };
  return letters[part] ?? part.replace(/^الفصل\s*/, "");
}

function periodName(period: string): string {
  return period === "p1" ? "الفترة الأولى" : period === "p2" ? "الفترة الثانية" : period === "final" ? "الاختبار النهائي" : "";
}

export function identityName(value: string): string {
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
  period: string; periodic: boolean; scopeKey: string; scopeLabel: string; order: string; remedial: boolean;
};

function entriesForAnalysis(a: StudentLevelAnalysis, inferredPeriod?: string): Entry[] {
  const w = a.wizard;
  const max = Number(w?.set?.max ?? a.max_score);
  if (!Number.isFinite(max) || max <= 0) return [];
  const year = String(w?.info?.year ?? "").trim();
  const term = String(w?.info?.term ?? "").trim();
  const period = String(w?.info?.period ?? "") || explicitPeriod(`${a.exam_type} ${a.title}`) || inferredPeriod || "other";
  const mode = w?.set?.mode === "compare" ? "compare" : "single";
  const periodic = mode === "single" && (period === "p1" || period === "p2");
  const activeClasses = w?.classes?.slice(0, Math.max(0, Number(w.set?.count ?? w.classes.length))) ?? [];
  const rows = activeClasses.length
    ? activeClasses.flatMap(c => {
        // إذا كان التحليل لفصل واحد محدد في الصف وبقي اسم التبويب الافتراضي «الفصل 1»، نعتمد فصل الصف الفعلي.
        const effectiveSection = activeClasses.length === 1 && c.name.trim() === "الفصل 1" && specificSection(a.grade) ? a.grade : c.name;
        return c.st.map(s => ({ name: s.n, section: effectiveSection, a: s.a, b: s.b, unclear: false }));
      })
    : a.students.map(s => ({ name: s.name, section: a.section, a: s.score, b: null as number | null, unclear: s.unclear ?? false }));
  const plans = (w?.plans ?? []).filter(p => p.type === "rem" && p.status !== "done");
  const order = a.updated_at || a.created_at || a.exam_date || "";
  return rows.flatMap(row => {
    const tests = mode === "compare"
      ? [{ score: row.a, test: w?.set?.t1 || "الاختبار الأول" }, { score: row.b, test: w?.set?.t2 || "الاختبار الثاني" }]
      : [{ score: row.a, test: a.exam_type || a.title || "الاختبار" }];
    return tests.map(t => {
      const pName = periodName(period);
      const label = periodic
        ? [...new Set([year, term, "نتائج الفترات (الفترة الأولى والثانية)"].filter(Boolean))].join(" · ")
        : [...new Set([year, term, pName, t.test].filter(Boolean))].join(" · ");
      const valid = !row.unclear && typeof t.score === "number" && Number.isFinite(t.score) && t.score >= 0 && t.score <= max;
      return {
        analysisId: a.id, name: resultDirectoryName(a,row.name), grade: a.grade, section: row.section, subject: a.subject || "المادة غير محددة",
        score: valid ? t.score : null, max, period, periodic,
        scopeKey: periodic ? JSON.stringify(["periodic", year, term]) : JSON.stringify([year, term, period, t.test]),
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

function periodSummary(items: StudentLevelPeriodScore[]): StudentLevelPeriodSummary | null {
  if (!items.length) return null;
  const total = Math.round(items.reduce((sum, x) => sum + (x.score ?? 0), 0) * 100) / 100;
  const totalMax = Math.round(items.reduce((sum, x) => sum + x.max, 0) * 100) / 100;
  const complete = items.every(x => x.score !== null);
  const percentage = complete && totalMax > 0 ? Math.round(total / totalMax * 1000) / 10 : null;
  return { total, totalMax, percentage };
}

/** معدل الفترتين للمادة = (الفترة الأولى + الفترة الثانية) ÷ ٢ بالنهاية الكبرى للمادة نفسها (٦٠ أو ١٠٠). */
export function periodAverageOf(p1: StudentLevelPeriodScore | null, p2: StudentLevelPeriodScore | null): { average: number; max: number } | null {
  if (!p1 || !p2 || p1.score === null || p2.score === null || p1.max <= 0 || p2.max <= 0) return null;
  return { average: Math.round(((p1.score + p2.score) / 2) * 100) / 100, max: Math.round(((p1.max + p2.max) / 2) * 100) / 100 };
}

/** مفتاح الإخوة: اسم الأب والجد والعائلة بعد حذف الاسم الأول؛ لا يُعتمد إلا عند اكتمال الأجزاء الثلاثة. */
export function siblingKey(name: string): string | null {
  const words = normalizeStudentName(name).split(" ").filter(word => word && word !== "بن" && word !== "ابن");
  const parts: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    if ((word === "عبد" || word === "ابو" || word === "ال") && words[i + 1]) { parts.push(word + words[i + 1]!); i++; }
    else parts.push(word);
  }
  const rest = parts.slice(1);
  return rest.length >= 3 ? rest.join(" ") : null;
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
    const classCompatible = (grade: string, e: Entry) => sameGrade(grade, e.grade)
      && !(specificSection(grade) && specificSection(e.section) && specificSection(grade) !== specificSection(e.section));
    const compatible = (e: Entry) => classCompatible(contact.grade, e);
    const retained = entries.filter(e => (contact.result_links ?? []).some(link => link.analysis_id === e.analysisId && normalizeStudentName(link.name) === normalizeStudentName(e.name) && classCompatible(link.grade, e)));
    let candidates = (byName.get(normalized) ?? []).filter(compatible);
    const identity = identityName(contact.student_name);
    // الاسم قد يكون مختصرًا أو ناقصًا في تحليل النتائج. نستخدم تطابقًا محافظًا
    // لثلاثة أجزاء على الأقل، أو جزأين مع توافق الصف، ولا نقبل المرشح إذا نافسه
    // طالب آخر في دليل الطلاب أو في التحليل نفسه.
    const contactTokens = identity.split(" ").filter(Boolean);
    const owners = [...directoryIdentities.values()].filter(c => {
      const other = identityName(c.student_name).split(" ").filter(Boolean);
      return contactTokens.length >= 2 && other.length >= 2
        && contactTokens.filter(token => other.includes(token)).length >= 2;
    });
    const alternatives = (byIdentity.get(identity) ?? []).filter(compatible);
    const sourceNames = new Map<string, Set<string>>();
    for (const e of alternatives) {
      const names = sourceNames.get(e.analysisId) ?? new Set<string>();
      names.add(normalizeStudentName(e.name));
      sourceNames.set(e.analysisId, names);
    }
    // Aliases may vary across subjects, but never merge competing students in one analysis.
    const partialMatches = entries.filter(e => {
      const tokens = identityName(e.name).split(" ").filter(Boolean);
      const shared = contactTokens.filter(token => tokens.includes(token)).length;
      const enough = shared >= 3 || (shared >= 2 && sameGrade(contact.grade, e.grade));
      return enough && sourceNames.get(e.analysisId)?.size === 1;
    });
    if (owners.length === 1) {
      candidates = [...new Set([...candidates, ...alternatives.filter(e => sourceNames.get(e.analysisId)?.size === 1), ...partialMatches])];
    }
    candidates = [...new Set([...candidates, ...retained])];
    const selected = new Map<string, { entry: Entry | null; ambiguous: boolean }>();
    const groups = new Map<string, Entry[]>();
    for (const entry of candidates) {
      const key = JSON.stringify([entry.analysisId, entry.scopeKey, entry.periodic ? entry.period : "", entry.subject]);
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
      const key = JSON.stringify([first.scopeKey, first.scopeLabel, first.periodic ? first.period : "", first.subject, first.periodic]);
      const previous = selected.get(key);
      if (!previous || first.order > (previous.entry?.order ?? "")) selected.set(key, { entry: matches.length === 1 ? matches[0]! : null, ambiguous: matches.length !== 1 });
    }
    const scopeGroups = new Map<string, { label: string; periodic: boolean; order: string; values: { subject: string; period: string; entry: Entry | null; ambiguous: boolean }[] }>();
    for (const [compound, value] of selected) {
      const [scopeKey, label, period, subject, periodic] = JSON.parse(compound) as [string, string, string, string, boolean];
      const old = scopeGroups.get(scopeKey) ?? { label, periodic, order: "", values: [] };
      old.values.push({ subject, period, ...value });
      old.order = (value.entry?.order ?? "") > old.order ? value.entry?.order ?? old.order : old.order;
      scopeGroups.set(scopeKey, old);
    }
    const standalone = plans.filter(p => nameCounts.get(normalized) === 1 && normalizeStudentName(p.student_name) === normalized);
    const scopes: StudentLevelScope[] = [...scopeGroups.entries()].map(([key, group]): StudentLevelScope => {
      const warnings = [...new Set(group.values.filter(v => v.ambiguous).map(v => `تعذر تأكيد نتيجة مادة ${v.subject} بسبب تكرار الاسم أو اختلاف الفصل؛ راجع البيانات قبل عرضها.`))];
      const coveredSubjects = new Set(group.values.map(v => v.subject));
      const visibleStandalone = standalone.filter(p => !coveredSubjects.has(p.subject.trim() || "المادة غير محددة في الخطة"));
      if (group.periodic) {
        const bySubject = new Map<string, { p1: Entry | null; p2: Entry | null }>();
        for (const v of group.values) {
          if (!v.entry || v.ambiguous) continue;
          const row = bySubject.get(v.subject) ?? { p1: null, p2: null };
          if (v.period === "p1") row.p1 = v.entry;
          else if (v.period === "p2") row.p2 = v.entry;
          bySubject.set(v.subject, row);
        }
        const subjects: StudentLevelSubject[] = [...bySubject.entries()].map(([subject, pair]) => {
          const p1 = pair.p1 ? { score: pair.p1.score, max: pair.p1.max } : null;
          const p2 = pair.p2 ? { score: pair.p2.score, max: pair.p2.max } : null;
          return {
            subject,
            score: p2 ? p2.score : p1 ? p1.score : null,
            max: p2 ? p2.max : p1 ? p1.max : 100,
            remedial: pair.p2 ? pair.p2.remedial : Boolean(pair.p1?.remedial),
            p1, p2, periodAverage: periodAverageOf(p1, p2)?.average ?? null, periodAverageMax: periodAverageOf(p1, p2)?.max ?? null,
          };
        }).sort((a, b) => a.subject.localeCompare(b.subject, "ar"));
        const p1Summary = periodSummary(subjects.flatMap(s => s.p1 ? [s.p1] : []));
        const p2Summary = periodSummary(subjects.flatMap(s => s.p2 ? [s.p2] : []));
        const allAveraged = subjects.length > 0 && subjects.every(s => s.periodAverage !== null && s.periodAverage !== undefined);
        const periodAverageTotal = allAveraged ? Math.round(subjects.reduce((sum, s) => sum + (s.periodAverage ?? 0), 0) * 100) / 100 : null;
        const periodAverageMax = allAveraged ? Math.round(subjects.reduce((sum, s) => sum + (s.periodAverageMax ?? 0), 0) * 100) / 100 : null;
        const periodAverage = periodAverageTotal !== null && periodAverageMax
          ? Math.round((periodAverageTotal / periodAverageMax) * 1000) / 10
          : null;
        const primary = p1Summary ?? p2Summary;
        const remedialSubjects = [...new Set([
          ...subjects.filter(s => s.remedial).map(s => s.subject),
          ...visibleStandalone.map(p => p.subject.trim() || "المادة غير محددة في الخطة"),
        ])].sort((a, b) => a.localeCompare(b, "ar"));
        return {
          key, label: group.label, kind: "periodic", subjects,
          total: primary?.total ?? 0, totalMax: primary?.totalMax ?? 0,
          percentage: periodAverage ?? primary?.percentage ?? null, level: "",
          remedialSubjects, warnings, p1Summary, p2Summary, periodAverage, periodAverageTotal, periodAverageMax,
        };
      }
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
      return {
        key, label: group.label, kind: "exam", subjects, total, totalMax, percentage,
        level: achievementLevel(percentage), remedialSubjects, warnings,
        p1Summary: null, p2Summary: null, periodAverage: null, periodAverageTotal: null, periodAverageMax: null,
      };
    }).filter(s => s.subjects.length > 0 || s.warnings.length > 0)
      .sort((a, b) => (scopeGroups.get(b.key)?.order ?? "").localeCompare(scopeGroups.get(a.key)?.order ?? "") || b.label.localeCompare(a.label, "ar"));
    return { key: `name:${normalized}|${contact.grade}`, name: contact.student_name, studentNumber: maskStudentNumber(contact.source_key), grade: unifiedClassName(contact.grade) || contact.grade || "غير محدد", scopes };
  });
  const withResults = cards.filter(c => c.scopes.some(s => s.subjects.length > 0)).length;
  return {
    schoolName: school?.print_school || school?.school_name || fallbackAnalysis?.wizard?.info?.school || "مدرسة طارق بن زياد",
    dept: school?.print_dept || school?.edu_dept || fallbackAnalysis?.wizard?.info?.region || "الإدارة العامة للتعليم بالمنطقة الشرقية",
    cards, stats: { students: cards.length, withResults, withoutResults: cards.length - withResults },
  };
}
