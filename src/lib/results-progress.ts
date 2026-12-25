/** التحليل الترابطي: يربط نتائج الطالب نفسه في المادة نفسها عبر الفترات من التحليلات المحفوظة فقط */
import { normName } from "@/lib/schedule-utils";
import { baseGrade, gradeRank } from "@/lib/grade-order";
import { resultDirectoryName } from "./results-distribution-names";

export type PeriodKey = "p1" | "p2" | "final" | "other";
export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "p1", label: "الفترة الأولى" },
  { key: "p2", label: "الفترة الثانية" },
  { key: "final", label: "الاختبار النهائي" },
  { key: "other", label: "اختبارات أخرى" },
];
export const periodLabel = (k: PeriodKey) => PERIODS.find((p) => p.key === k)?.label ?? "اختبارات أخرى";

export type AnalysisLike = { id?: string | undefined; title?: string; subject: string; grade: string; section: string; exam_type: string; max_score: number; thresholds?: any; students: { name: string; score: number | null }[]; wizard?: any; created_at?: string };
export type PRes = { aid: string; subject: string; grade: string; cls: string; year?: string; term?: string; period: PeriodKey; type: string; date: string; name: string; key: string; score: number; max: number; pass: number; pct: number; fail: boolean; teachers: string[] };
export type PlanLink = { aid: string; id: string; title: string; type: "rem" | "enr"; subject: string; skills: string; status: string; done: number; planned: number; students: string[]; base: Record<string, number | null>; post: Record<string, number | null>; max: number; pass: number; teachers: string[]; grade: string; continuityKey?: string; originAnalysisId?: string; period: PeriodKey; year: string; term: string };

const split = (s: unknown) => String(s ?? "").split(/[،,]/).map((x) => x.trim()).filter(Boolean);
const isG = (v: unknown): v is number => typeof v === "number" && !isNaN(v);

function gradeKey(value: string): string {
  const rank = gradeRank(value);
  return rank !== 99 ? String(rank) : baseGrade(value);
}

export function specificSectionKey(value: string): string {
  const arabicDigits = "٠١٢٣٤٥٦٧٨٩";
  const normalized = String(value ?? "").replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d))).replace(/[أإآ]/g, "ا").trim();
  const part = /[\/\-]/.test(normalized) ? normalized.split(/[\/\-]/).at(-1)!.trim() : normalized.split(/\s+/).at(-1) ?? "";
  if (!part || part === "الكل") return "";
  const letters: Record<string, string> = { ا: "1", ب: "2", ج: "3", د: "4", ه: "5", هـ: "5", و: "6" };
  const code = letters[part] ?? part.replace(/^الفصل\s*/, "");
  return /^[1-9]\d*$/.test(code) ? code : "";
}

/** يجمع سجلات الطالب نفسه عبر الفترتين حتى لو رُصدت الأولى «الكل» والثانية لكل فصل على حدة، دون خلط طالبين بنفس الاسم في فصلين مختلفين */
export function groupStudentPeriods<T extends { key: string; subject: string; grade: string; cls: string; year?: string; term?: string }>(rows: T[]): [string, T[]][] {
  const byStudent = new Map<string, T[]>();
  for (const r of rows) {
    const base = [r.key, r.subject, gradeKey(r.grade), r.year ?? "", r.term ?? ""].join("|");
    byStudent.set(base, [...(byStudent.get(base) ?? []), r]);
  }
  const out: [string, T[]][] = [];
  for (const [base, list] of byStudent) {
    const sections = new Set(list.map((r) => specificSectionKey(r.cls)).filter(Boolean));
    if (sections.size <= 1) {
      const sec = [...sections][0] ?? "";
      out.push([`${base}|${sec}`, list]);
    } else {
      const splitBySec = new Map<string, T[]>();
      for (const r of list) {
        const sec = specificSectionKey(r.cls);
        splitBySec.set(sec, [...(splitBySec.get(sec) ?? []), r]);
      }
      for (const [sec, sub] of splitBySec) out.push([`${base}|${sec}`, sub]);
    }
  }
  return out;
}

/** يحدد الفترة من نص نوع الاختبار/العنوان؛ وإلا يرتّب الاختبارات الفترية زمنيًا (الأول = الفترة الأولى) */
export function explicitPeriod(text: string): PeriodKey | null {
  const t = text.replace(/[إأآ]/g, "ا");
  if (/(نهاي|نهائي|النهائي|ختامي|فصلي)/.test(t)) return "final";
  if (/(الفتره|الفترة)\s*(الثانيه|الثانية|2|٢)|فتري\s*(ثان|2|٢)/.test(t)) return "p2";
  if (/(الفتره|الفترة)\s*(الاولى|الأولى|1|١)|فتري\s*(اول|1|١)/.test(t)) return "p1";
  return null;
}
const isPeriodic = (t: string) => /(فتر|فتري)/.test(t);

export function inferredPeriodicPeriods(list: AnalysisLike[]): Map<string, PeriodKey> {
  // ترتيب زمني للفترية غير المحددة داخل (مادة + صف + فصل دراسي + عام)
  const order = new Map<string, PeriodKey>();
  const groups = new Map<string, AnalysisLike[]>();
  const explicitSeen = new Map<string, Set<string>>();
  for (const a of list) {
    const txt = `${a.exam_type} ${a.title ?? ""}`;
    const w = a.wizard?.info ?? {};
    const g = [a.subject, gradeKey(a.grade), w.term ?? "", w.year ?? ""].join("|");
    const explicit: PeriodKey | null = w.period || explicitPeriod(txt);
    if (explicit === "p1" || explicit === "p2") {
      const seen = explicitSeen.get(g) ?? new Set<string>();
      rowsOf(a).map((r) => normName(r.n)).forEach((n) => seen.add(explicit === "p1" ? n : "2|" + n));
      explicitSeen.set(g, seen);
      continue;
    }
    if (explicit || !isPeriodic(txt)) continue;
    groups.set(g, [...(groups.get(g) ?? []), a]);
  }
  for (const [g, arr] of groups.entries()) {
    // التحليلات المتعددة لنفس المادة والصف بتاريخ متقارب (فصول مختلفة) تعد فترة واحدة؛ نفصل عند وجود الطالب نفسه مرتين
    const sorted = [...arr].sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)));
    const seen = new Set<string>(explicitSeen.get(g));
    let p: PeriodKey = "p1";
    for (const a of sorted) {
      const names = rowsOf(a).map((r) => normName(r.n));
      if (p === "p1" && names.some((n) => seen.has(n))) p = "p2";
      else if (p === "p2" && names.some((n) => seen.has("2|" + n))) p = "other";
      names.forEach((n) => seen.add(p === "p1" ? n : "2|" + n));
      order.set(a.id ?? "", p);
    }
  }
  return order;
}

export function buildResults(list: AnalysisLike[]): PRes[] {
  const order = inferredPeriodicPeriods(list);
  const out: PRes[] = [];
  for (const a of list) {
    const w = a.wizard;
    const max = Number(w?.set?.max ?? a.max_score) || 100;
    const pass = max === 60 ? 35 : Number(w?.set?.pass ?? Math.round(((a.thresholds?.struggling ?? 50) / 100) * max));
    const period: PeriodKey = w?.info?.period || explicitPeriod(`${a.exam_type} ${a.title ?? ""}`) || order.get(a.id ?? "") || "other";
    const teachers = split(w?.info?.teacher);
    for (const s of rowsOf(a)) {
      if (!s.n?.trim() || !isG(s.s)) continue;
      const pct = (s.s / max) * 100;
      out.push({ aid: a.id ?? "", subject: a.subject || "—", grade: baseGrade(a.grade), cls: s.c || "", year: w?.info?.year ?? "", term: w?.info?.term ?? "", period, type: a.exam_type, date: a.created_at ?? "", name: s.n.trim(), key: normName(s.n), score: s.s, max, pass, pct, fail: s.s < pass, teachers });
    }
  }
  return out;
}

function rowsOf(a: AnalysisLike): { n: string; s: unknown; c: string }[] {
  const w = a.wizard;
  return w?.classes
    ? w.classes.slice(0, w.set?.count ?? w.classes.length).flatMap((c: any) => (c.st ?? []).map((s: any) => ({ n: resultDirectoryName(a,s.n), s: w.set?.mode === "compare" ? s.b : s.a, c: c.name })))
    : (a.students ?? []).map((s) => ({ n: resultDirectoryName(a,s.name), s: s.score, c: a.section }));
}

export type Track = { key: string; name: string; subject: string; grade: string; cls: string; teachers: string[]; by: Partial<Record<PeriodKey, PRes>>; first: PRes; last: PRes; change: number | null; trend: "up" | "down" | "flat" | "single"; failCount: number; repeatedFail: boolean };

/** مسار الطالب في المادة: آخر نتيجة لكل فترة، والتغير بين أول وآخر فترة متاحة */
export function buildTracks(rs: PRes[]): Track[] {
  const rank: Record<PeriodKey, number> = { p1: 1, p2: 2, other: 3, final: 4 };
  return groupStudentPeriods(rs).flatMap(([, arr]) => {
    const by: Partial<Record<PeriodKey, PRes>> = {};
    [...arr].sort((a, b) => a.date.localeCompare(b.date)).forEach((r) => (by[r.period] = r));
    const seq = (Object.keys(by) as PeriodKey[]).sort((a, b) => rank[a] - rank[b]).flatMap((k) => by[k] ? [by[k]] : []);
    const first = seq[0], last = seq[seq.length - 1];
    if (!first || !last) return [];
    const cls = [...seq].reverse().find((r) => specificSectionKey(r.cls))?.cls || last.cls;
    const change = seq.length > 1 ? last.pct - first.pct : null;
    const failCount = seq.filter((x) => x.fail).length;
    const trend: Track["trend"] = change == null ? "single" : change > 2 ? "up" : change < -2 ? "down" : "flat";
    return [{ key: first.key, name: last.name, subject: last.subject, grade: last.grade, cls, teachers: [...new Set(arr.flatMap((x) => x.teachers))], by, first, last, change, trend, failCount, repeatedFail: failCount >= 2 }];
  });
}

export function buildPlans(list: AnalysisLike[]): PlanLink[] {
  const inferred = inferredPeriodicPeriods(list);
  const all = list.flatMap((a) => {
    const w = a.wizard; if (!w?.plans?.length) return [];
    const max = Number(w?.set?.max ?? a.max_score) || 100;
    const pass = Number(w?.set?.pass ?? Math.round(((a.thresholds?.struggling ?? 50) / 100) * max));
    const base: Record<string, number | null> = {};
    rowsOf(a).forEach((r) => (base[r.n] = isG(r.s) ? r.s : null));
    const candidate = w?.info?.period || explicitPeriod(`${a.exam_type} ${a.title ?? ""}`) || inferred.get(a.id ?? "") || "other";
    const period: PeriodKey = ["p1", "p2", "final"].includes(candidate) ? candidate : "other";
    return (w.plans as any[]).map((p): PlanLink => ({ aid: a.id ?? "", id: p.id, title: p.title, type: p.type, subject: a.subject, skills: p.skills ?? "", status: p.status, done: p.sessions?.length ?? 0, planned: p.sessionsPlanned ?? 0, students: (p.students ?? []).map((n:string)=>resultDirectoryName(a,n)), base, post: Object.fromEntries(Object.entries(p.post ?? {}).map(([n,v])=>[resultDirectoryName(a,n),v])) as Record<string,number|null>, max, pass, teachers: split(w?.info?.teacher), grade: baseGrade(a.grade), continuityKey: p.continuityKey, originAnalysisId: p.originAnalysisId, period, year: String(w?.info?.year ?? ""), term: String(w?.info?.term ?? "") }));
  });
  const latest = new Map<string, { plan: PlanLink; order: string }>();
  const rank: Record<PeriodKey, number> = { p1: 1, p2: 2, final: 3, other: 0 };
  for (const plan of all) {
    const key = plan.continuityKey || `${plan.originAnalysisId || plan.aid}:${plan.id}`;
    const order = `${String(rank[plan.period]).padStart(2, "0")}:${plan.aid}`;
    if ((latest.get(key)?.order ?? "") < order) latest.set(key, { plan, order });
  }
  return [...latest.values()].map(v => v.plan);
}

export type Response = "improved" | "noresponse" | "pending";
/** استجابة الطالب للعلاج: درجة إعادة القياس، وإلا أي نتيجة لاحقة لنفس المادة */
export function responseOf(p: PlanLink, name: string, tracks: Track[]): { r: Response; gain: number | null } {
  const b = p.base[name], post = p.post[name];
  if (isG(b) && isG(post)) { const gain = ((post - b) / p.max) * 100; return { r: post >= p.pass && gain > 0 ? "improved" : "noresponse", gain }; }
  const t = tracks.find((x) => x.key === normName(name) && x.subject === p.subject);
  if (t && t.last.aid !== p.aid && isG(b)) { const gain = t.last.pct - (b / p.max) * 100; return { r: !t.last.fail && gain > 0 ? "improved" : "noresponse", gain }; }
  return { r: "pending", gain: null };
}
