import { describe, expect, it } from "vitest";
import { achievementLevel, buildStudentLevelPayload, maskStudentNumber, type StudentLevelAnalysis, type StudentLevelContact } from "./student-level";

const contact = (name: string, key = `import-student:${Math.abs([...name].reduce((n, c) => n + c.charCodeAt(0), 0))}123456`): StudentLevelContact => ({ source_key: key, student_name: name, grade: "الرابع / أ" });
function analysis(name: string, score: number | null, subject = "العلوم", max = 100): StudentLevelAnalysis {
  return { id: `${subject}-${name}`, title: "اختبار الفترة الأولى", subject, grade: "الرابع الابتدائي الكل", section: "الرابع / أ", exam_type: "اختبار فتري", exam_date: "2026-11-01", max_score: max, created_at: "2026-11-01", students: [{ name, score }], wizard: { info: { year: "1448هـ", term: "الأول", period: "p1" }, set: { mode: "single", max }, classes: [{ name: "الرابع / أ", st: [{ n: name, a: score, b: null }] }], plans: [] } };
}

describe("بطاقة مستوى الطالب", () => {
  it("تحسب النسبة من مجموع الدرجات والنهايات الكبرى المختلفة ٤٠ و١٠٠", () => {
    const payload = buildStudentLevelPayload([contact("طالب تجريبي", "import-student:1234567890")], [analysis("طالب تجريبي", 30, "العلوم", 40), analysis("طالب تجريبي", 80, "اللغة العربية", 100)], [], null);
    const scope = payload.cards[0]?.scopes[0];
    expect(scope?.total).toBe(110);
    expect(scope?.totalMax).toBe(140);
    expect(scope?.percentage).toBe(78.6);
  });

  it("تعرض جميع الأبناء المرتبطين برقم ولي الأمر بعد تصفية جهات الاتصال", () => {
    const payload = buildStudentLevelPayload([contact("الابن الأول"), contact("الابن الثاني")], [analysis("الابن الأول", 90), analysis("الابن الثاني", 95)], [], null);
    expect(payload.cards.map(c => c.name)).toEqual(["الابن الأول", "الابن الثاني"]);
    expect(payload.stats.withResults).toBe(2);
  });

  it("لا تفترض خطة علاجية لمجرد انخفاض الدرجة", () => {
    const payload = buildStudentLevelPayload([contact("طالب منخفض")], [analysis("طالب منخفض", 20)], [], null);
    expect(payload.cards[0]?.scopes[0]?.remedialSubjects).toEqual([]);
  });

  it("تظهر الخطة العلاجية الفعلية وتحدد مادتها", () => {
    const a = analysis("طالب لديه خطة", 20);
    a.wizard!.plans = [{ type: "rem", status: "active", students: ["طالب لديه خطة"] }];
    const payload = buildStudentLevelPayload([contact("طالب لديه خطة")], [a], [], null);
    expect(payload.cards[0]?.scopes[0]?.remedialSubjects).toEqual(["العلوم"]);
  });

  it("لا تعرض نتيجة ملتبسة عند تكرار الاسم في فصلين", () => {
    const a = analysis("اسم مكرر", 90);
    a.wizard!.classes = [{ name: "الرابع / أ", st: [{ n: "اسم مكرر", a: 90, b: null }] }, { name: "الرابع / ب", st: [{ n: "اسم مكرر", a: 40, b: null }] }];
    a.wizard!.set!.count = 2;
    const payload = buildStudentLevelPayload([{ source_key: null, student_name: "اسم مكرر", grade: "الرابع" }], [a], [], null);
    expect(payload.cards[0]?.scopes[0]?.subjects).toEqual([]);
    expect(payload.cards[0]?.scopes[0]?.warnings).toHaveLength(1);
  });

  it("تطابق الفصل عند تكرار الاسم وتستخدم اختلاف الأحرف والأرقام", () => {
    const a = analysis("اسم مكرر", 90);
    a.wizard!.classes = [{ name: "الرابع / 1", st: [{ n: "اسم مكرر", a: 90, b: null }] }, { name: "الرابع / 2", st: [{ n: "اسم مكرر", a: 40, b: null }] }];
    a.wizard!.set!.count = 2;
    const payload = buildStudentLevelPayload([contact("اسم مكرر")], [a], [], null);
    expect(payload.cards[0]?.scopes[0]?.subjects[0]?.score).toBe(90);
  });

  it("لا تكشف رقم الهوية كاملًا أو مفتاح المصدر في البطاقة", () => {
    const payload = buildStudentLevelPayload([contact("طالب خاص", "import-student:1234567890")], [analysis("طالب خاص", 100)], [], null);
    expect(payload.cards[0]?.studentNumber).toBe("••••••7890");
    expect(JSON.stringify(payload)).not.toContain("1234567890");
  });

  it("لا تحول الدرجة غير المرصودة إلى صفر وتُظهر النتيجة غير مكتملة", () => {
    const payload = buildStudentLevelPayload([contact("طالب غائب")], [analysis("طالب غائب", null)], [], null);
    expect(payload.cards[0]?.scopes[0]?.percentage).toBeNull();
    expect(payload.cards[0]?.scopes[0]?.level).toBe("غير مكتمل");
  });

  it("تستخدم مستويات التحصيل المعتمدة بصريًا", () => {
    expect(achievementLevel(90)).toBe("ممتاز");
    expect(achievementLevel(80)).toBe("جيد جدًا");
    expect(achievementLevel(70)).toBe("جيد");
    expect(achievementLevel(50)).toBe("مقبول");
    expect(achievementLevel(49.9)).toBe("دون حد النجاح");
  });

  it("لا تنسب خطة قديمة بالاسم فقط عند وجود طالبين مختلفين بالاسم نفسه", () => {
    const selected = [contact("اسم متشابه", "import-student:1111111111")];
    const directory = [...selected, contact("اسم متشابه", "import-student:2222222222")];
    const payload = buildStudentLevelPayload(selected, [analysis("اسم متشابه", 70)], [{ student_name: "اسم متشابه", subject: "العلوم" }], null, directory);
    expect(payload.cards[0]?.scopes[0]?.remedialSubjects).toEqual([]);
  });

  it("تنعكس درجة المصدر الجديدة عند إعادة بناء البطاقة دون نسخة ثابتة", () => {
    const contacts = [contact("طالب متغير")];
    const before = buildStudentLevelPayload(contacts, [analysis("طالب متغير", 40)], [], null);
    const after = buildStudentLevelPayload(contacts, [analysis("طالب متغير", 50)], [], null);
    expect(before.cards[0]?.scopes[0]?.percentage).toBe(40);
    expect(after.cards[0]?.scopes[0]?.percentage).toBe(50);
  });

  it("تخفي معظم رقم الطالب اليدوي غير الموجود", () => {
    expect(maskStudentNumber(null)).toBe("غير مسجل");
  });
});
