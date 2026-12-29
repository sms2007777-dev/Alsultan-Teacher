import { describe, expect, it } from "vitest";
import { achievementLevel, buildStudentLevelPayload, maskStudentNumber, siblingKey, type StudentLevelAnalysis, type StudentLevelContact } from "./student-level";

const contact = (name: string, key = `import-student:${Math.abs([...name].reduce((n, c) => n + c.charCodeAt(0), 0))}123456`): StudentLevelContact => ({ source_key: key, student_name: name, grade: "الرابع / أ" });
function analysis(name: string, score: number | null, subject = "العلوم", max = 100): StudentLevelAnalysis {
  return { id: `${subject}-${name}`, title: "اختبار الفترة الأولى", subject, grade: "الرابع الابتدائي الكل", section: "الرابع / أ", exam_type: "اختبار فتري", exam_date: "2026-11-01", max_score: max, created_at: "2026-11-01", students: [{ name, score }], wizard: { info: { year: "1448هـ", term: "الأول", period: "p1" }, set: { mode: "single", max }, classes: [{ name: "الرابع / أ", st: [{ n: name, a: score, b: null }] }], plans: [] } };
}

describe("إخوة ولي الأمر", () => {
  it("يطابق الإخوة باسم الأب والجد والعائلة مع اختلاف «بن» والهمزات", () => {
    expect(siblingKey("عبدالله بن مصطفى بن عبدالله الهتلان")).toBe(siblingKey("ريان مصطفى عبدالله الهتلان"));
    expect(siblingKey("عبد الله مصطفى عبدالله الهتلان")).toBe(siblingKey("ريان مصطفى عبدالله الهتلان"));
  });
  it("لا يربط عند نقص الاسم عن أب وجد وعائلة أو اختلاف أحدها", () => {
    expect(siblingKey("عبدالرحمن رامز الطحان")).toBeNull();
    expect(siblingKey("محمد زاهر _ الشيخ")).toBeNull();
    expect(siblingKey("ريان مصطفى علي الهتلان")).not.toBe(siblingKey("ريان مصطفى عبدالله الهتلان"));
  });
});

describe("بطاقة مستوى الطالب", () => {
  it("تبقي النتائج السابقة بعد نقل الطالب دون نقل درجات التحليل أو توسيع المطابقة", () => {
    const old = analysis("طالب منقول", 82);
    const unrelated = analysis("طالب منقول", 11, "الرياضيات");
    const moved = { ...contact("طالب منقول"), grade: "رابع ٢", result_links: [{ analysis_id: old.id, name: "طالب منقول", grade: "رابع ١" }] };
    const before = JSON.stringify([old, unrelated]);
    const payload = buildStudentLevelPayload([moved], [old, unrelated], [], null);
    expect(payload.cards[0]?.grade).toBe("رابع ٢");
    expect(payload.cards[0]?.scopes[0]?.subjects.map(s => s.subject)).toEqual(["العلوم"]);
    expect(payload.cards[0]?.scopes[0]?.total).toBe(82);
    expect(JSON.stringify([old, unrelated])).toBe(before);
  });
  it("لا تنقل رابط نتائج الطالب إلى طالب آخر يحمل اسمًا مختلفًا", () => {
    const old = analysis("طالب آخر", 82);
    const moved = { ...contact("طالب منقول"), grade: "رابع ٢", result_links: [{ analysis_id: old.id, name: "طالب منقول", grade: "رابع ١" }] };
    expect(buildStudentLevelPayload([moved], [old], [], null).stats.withResults).toBe(0);
  });
  it("تحتفظ بروابط عدة نقلات وبالاسم الأصلي لنتائج الطالب السابقة", () => {
    const old = analysis("اسم الطالب السابق", 82);
    const moved = { ...contact("اسم الطالب المصحح"), grade: "رابع ٣", result_links: [{ analysis_id: old.id, name: "اسم الطالب السابق", grade: "رابع ١" }] };
    expect(buildStudentLevelPayload([moved], [old], [], null).cards[0]?.scopes[0]?.total).toBe(82);
  });
  it("تجمع مواد السادس الثماني عند غياب الفترة في بعض التحليلات الفترية القديمة", () => {
    const subjects = ["العلوم", "المهارات الحياتية", "الرياضيات", "اللغة العربية", "اللغة الإنجليزية", "المهارات الرقمية", "الدراسات الإسلامية", "الدراسات الاجتماعية"];
    const list = subjects.map((subject, i) => {
      const a = analysis("سعود عبدالسلام بن محمد السماعيل", 80, subject);
      a.grade = "السادس ابتدائي الكل";
      a.title = `تحليل نتائج ${subject} - السادس - اختبار فتري`;
      a.wizard!.classes![0]!.name = "السادس / الكل";
      if (i > 1) delete a.wizard!.info!.period;
      return a;
    });
    const payload = buildStudentLevelPayload([{ ...contact("سعود عبدالسلام بن محمد السماعيل"), grade: "السادس / أ" }], list, [], null);
    expect(payload.cards[0]?.scopes).toHaveLength(1);
    expect(payload.cards[0]?.scopes[0]?.subjects).toHaveLength(8);
    expect(payload.cards[0]?.scopes[0]?.total).toBe(640);
    expect(payload.cards[0]?.scopes[0]?.totalMax).toBe(800);
  });

  it("تعرض الفترة الأولى والثانية جنبًا إلى جنب في البطاقة نفسها مع معدل الفترات من ١٠٠ دون تقدير وتبقي النهائي مستقلًا", () => {
    const first = analysis("طالب فترات", 40);
    const second = analysis("طالب فترات", 70);
    first.id = "first"; second.id = "second";
    first.title = second.title = "اختبار فتري";
    delete first.wizard!.info!.period; delete second.wizard!.info!.period;
    second.created_at = "2026-12-01";
    const final = analysis("طالب فترات", 90);
    final.id = "final"; final.wizard!.info!.period = "final";
    const scopes = buildStudentLevelPayload([contact("طالب فترات")], [first, second, final], [], null).cards[0]!.scopes;
    expect(scopes).toHaveLength(2);
    const periodic = scopes.find(s => s.kind === "periodic")!;
    const finalScope = scopes.find(s => s.kind === "exam")!;
    expect(periodic.subjects[0]?.p1).toEqual({ score: 40, max: 100 });
    expect(periodic.subjects[0]?.p2).toEqual({ score: 70, max: 100 });
    expect(periodic.subjects[0]?.periodAverage).toBe(55);
    expect(periodic.periodAverage).toBe(55);
    expect(periodic.level).toBe("");
    expect(finalScope.total).toBe(90);
    expect(finalScope.level).toBe("ممتاز");
  });

  it("تحسب معدل الفترات بجمع الفترتين وقسمتهما على ٢ بنهاية المادة نفسها للمواد من ٦٠ ومن ١٠٠ وتدمج الفترتين رغم اختلاف نص نوع الاختبار", () => {
    const math1 = analysis("طالب معدل", 54, "الرياضيات", 60);
    const math2 = analysis("طالب معدل", 48, "الرياضيات", 60);
    math2.id = "math2"; math2.exam_type = "اختبار الفترة الثانية"; math2.wizard!.info!.period = "p2";
    const islamic1 = analysis("طالب معدل", 90, "الدراسات الإسلامية", 100);
    const islamic2 = analysis("طالب معدل", 80, "الدراسات الإسلامية", 100);
    islamic2.id = "islamic2"; islamic2.exam_type = "اختبار الفترة الثانية"; islamic2.wizard!.info!.period = "p2";
    const scope = buildStudentLevelPayload([contact("طالب معدل")], [math1, math2, islamic1, islamic2], [], null).cards[0]!.scopes[0]!;
    expect(scope.kind).toBe("periodic");
    expect(scope.subjects.find(s => s.subject === "الرياضيات")?.periodAverage).toBe(51);
    expect(scope.subjects.find(s => s.subject === "الرياضيات")?.periodAverageMax).toBe(60);
    expect(scope.subjects.find(s => s.subject === "الدراسات الإسلامية")?.periodAverage).toBe(85);
    expect(scope.subjects.find(s => s.subject === "الدراسات الإسلامية")?.periodAverageMax).toBe(100);
    expect(scope.periodAverageTotal).toBe(136);
    expect(scope.periodAverageMax).toBe(160);
    expect(scope.periodAverage).toBe(85);
    expect(scope.level).toBe("");
  });

  it("لا تحسب معدل الفترات عند غياب الفترة الثانية ولا تقسم الأولى على ٢", () => {
    const onlyP1 = analysis("طالب فترة أولى", 80, "العلوم", 100);
    const scope = buildStudentLevelPayload([contact("طالب فترة أولى")], [onlyP1], [], null).cards[0]!.scopes[0]!;
    expect(scope.kind).toBe("periodic");
    expect(scope.subjects[0]?.p1).toEqual({ score: 80, max: 100 });
    expect(scope.subjects[0]?.p2).toBeNull();
    expect(scope.subjects[0]?.periodAverage).toBeNull();
    expect(scope.periodAverage).toBeNull();
    expect(scope.level).toBe("");
  });

  it("تستنتج الفترة الثانية تلقائيًا لتحليل فتري لاحق غير محدد الفترة عند وجود فترة أولى محددة", () => {
    const p1 = analysis("طالب استنتاج", 50, "العلوم", 100);
    p1.id = "p1-explicit"; p1.wizard!.info!.period = "p1"; p1.created_at = "2026-11-01";
    const p2 = analysis("طالب استنتاج", 90, "العلوم", 100);
    p2.id = "p2-undated"; p2.title = "اختبار فتري"; delete p2.wizard!.info!.period; p2.created_at = "2026-12-01";
    const scope = buildStudentLevelPayload([contact("طالب استنتاج")], [p1, p2], [], null).cards[0]!.scopes[0]!;
    expect(scope.subjects[0]?.p1?.score).toBe(50);
    expect(scope.subjects[0]?.p2?.score).toBe(90);
    expect(scope.subjects[0]?.periodAverage).toBe(70);
  });

  it("تربط الفترة الأولى (الكل) بالفترة الثانية المدخلة لكل فصل على حدة دون خلط الفصول", () => {
    const p1All = analysis("طالب فصل أ", 54, "الرياضيات", 60);
    p1All.id = "p1-all"; p1All.grade = "السادس ابتدائي الكل"; p1All.section = "السادس / الكل";
    p1All.wizard!.classes = [{ name: "السادس / الكل", st: [{ n: "طالب فصل أ", a: 54, b: null }, { n: "طالب فصل ب", a: 36, b: null }] }];
    const p2A = analysis("طالب فصل أ", 48, "الرياضيات", 60);
    p2A.id = "p2-a"; p2A.grade = "السادس / أ"; p2A.section = "السادس / أ"; p2A.wizard!.info!.period = "p2";
    p2A.wizard!.classes = [{ name: "السادس / أ", st: [{ n: "طالب فصل أ", a: 48, b: null }] }];
    const p2B = analysis("طالب فصل ب", 48, "الرياضيات", 60);
    p2B.id = "p2-b"; p2B.grade = "السادس / ب"; p2B.section = "الفصل 1"; p2B.wizard!.info!.period = "p2";
    p2B.wizard!.classes = [{ name: "الفصل 1", st: [{ n: "طالب فصل ب", a: 48, b: null }] }];
    const contacts: StudentLevelContact[] = [
      { ...contact("طالب فصل أ", "import-student:1001"), grade: "السادس / أ" },
      { ...contact("طالب فصل ب", "import-student:1002"), grade: "السادس / ب" },
    ];
    const payload = buildStudentLevelPayload(contacts, [p1All, p2A, p2B], [], null);
    const cardA = payload.cards.find(c => c.name === "طالب فصل أ")!.scopes[0]!;
    const cardB = payload.cards.find(c => c.name === "طالب فصل ب")!.scopes[0]!;
    expect(cardA.subjects[0]?.p1).toEqual({ score: 54, max: 60 });
    expect(cardA.subjects[0]?.p2).toEqual({ score: 48, max: 60 });
    expect(cardA.subjects[0]?.periodAverage).toBe(51);
    expect(cardB.subjects[0]?.p1).toEqual({ score: 36, max: 60 });
    expect(cardB.subjects[0]?.p2).toEqual({ score: 48, max: 60 });
    expect(cardB.subjects[0]?.periodAverage).toBe(42);
  });

  it("تطابق الصيغة الموحدة للفصول (أول ١، خامس ٣، خامس الكل) مع سجلات التواصل", () => {
    const p1All = analysis("طالب خامس", 80, "العلوم", 100);
    p1All.id = "p1-5all"; p1All.grade = "خامس الكل"; p1All.section = "خامس الكل";
    p1All.wizard!.classes = [{ name: "خامس الكل", st: [{ n: "طالب خامس", a: 80, b: null }] }];
    const p2Three = analysis("طالب خامس", 90, "العلوم", 100);
    p2Three.id = "p2-53"; p2Three.grade = "خامس ٣"; p2Three.section = "خامس ٣"; p2Three.wizard!.info!.period = "p2";
    p2Three.wizard!.classes = [{ name: "خامس ٣", st: [{ n: "طالب خامس", a: 90, b: null }] }];
    const payload = buildStudentLevelPayload([{ ...contact("طالب خامس", "import-student:5555"), grade: "خامس ج" }], [p1All, p2Three], [], null);
    const card = payload.cards[0]!;
    expect(card.grade).toBe("خامس ٣");
    expect(card.scopes[0]?.subjects[0]?.p1?.score).toBe(80);
    expect(card.scopes[0]?.subjects[0]?.p2?.score).toBe(90);
    expect(card.scopes[0]?.subjects[0]?.periodAverage).toBe(85);
  });

  it("تبقي اختباري المقارنة والعامين الدراسيين مستقلين", () => {
    const a = analysis("طالب مقارنة", 40);
    a.wizard!.set!.mode = "compare";
    a.wizard!.classes![0]!.st[0]!.b = 70;
    const b = analysis("طالب مقارنة", 90);
    b.id = "another-year"; b.wizard!.info!.year = "1449هـ";
    const scopes = buildStudentLevelPayload([contact("طالب مقارنة")],[a,b],[],null).cards[0]!.scopes;
    expect(scopes).toHaveLength(3);
    expect(scopes.map(s=>s.total).sort((a,b)=>a-b)).toEqual([40,70,90]);
  });

  it("تعرض المادة الفترية غير المحددة ذات الدرجة المفقودة دون اختراع صفر", () => {
    const a = analysis("طالب درجة مفقودة", null);
    a.title = "اختبار فتري"; delete a.wizard!.info!.period;
    const scope = buildStudentLevelPayload([contact("طالب درجة مفقودة")],[a],[],null).cards[0]!.scopes[0];
    expect(scope?.subjects[0]?.score).toBeNull();
    expect(scope?.percentage).toBeNull();
    expect(scope?.label).toContain("الفترة الأولى");
  });

  it("يربط اختلاف بن والمسافات فقط عندما تكون الهوية فريدة داخل الصف", () => {
    const a = analysis("حمود بن علي بن حمود السعوي", 87);
    const b = analysis("حمود علي حمود السعوي", 75, "الرياضيات");
    const scopes = buildStudentLevelPayload([contact("حمود علي حمود السعوي")], [a,b], [], null).cards[0]!.scopes;
    expect(scopes[0]?.subjects).toHaveLength(2);
    expect(scopes[0]?.total).toBe(162);
    const spaces = buildStudentLevelPayload([contact("عبدالرحمن أحمد سالم")], [analysis("عبد الرحمن احمد سالم", 60)], [], null);
    expect(spaces.cards[0]?.scopes[0]?.total).toBe(60);
  });

  it("يربط الاسم الناقص عند تشابه ثلاثة أجزاء حتى مع اختلاف الصف", () => {
    const source = analysis("محمد عبدالله صالح العتيبي", 88);
    source.grade = "السادس ابتدائي الكل";
    source.wizard!.classes![0]!.name = "السادس / ب";
    const moved = { ...contact("محمد عبدالله صالح العتيبي"), grade: "رابع / أ" };
    const payload = buildStudentLevelPayload([moved], [source], [], null);
    expect(payload.cards[0]?.scopes[0]?.subjects[0]?.score).toBe(88);
  });

  it("يربط اسمين مشتركين عند تطابق الصف مع بقاء الهوية فريدة", () => {
    const source = analysis("محمد عبدالله", 77);
    source.grade = "رابع ١";
    source.wizard!.classes![0]!.name = "رابع ١";
    const payload = buildStudentLevelPayload([contact("محمد عبدالله صالح العتيبي")], [source], [], null);
    expect(payload.cards[0]?.scopes[0]?.subjects[0]?.score).toBe(77);
  });

  it("لا يربط الاسم الناقص عند وجود طالبين منافسين بالاسم نفسه", () => {
    const source = analysis("محمد عبدالله صالح", 77);
    const first = contact("محمد عبدالله صالح العتيبي", "first");
    const second = contact("محمد عبدالله صالح القحطاني", "second");
    const payload = buildStudentLevelPayload([first], [source], [], null, [first, second]);
    expect(payload.stats.withResults).toBe(0);
  });

  it("لا يربط الاسم المختصر أو اسم العائلة المختلف تخمينًا", () => {
    const payload = buildStudentLevelPayload([contact("عمر مرعي ناصر سعيد"),contact("سعود عبدالسلام")], [analysis("عمر مرعي ناصر باجحاو", 95),analysis("سعود عبدالسلام بن محمد السماعيل", 80)], [], null);
    expect(payload.stats.withResults).toBe(0);
  });

  it("لا يعرض درجة من صف أو فصل مختلف حتى عند تطابق الاسم", () => {
    const a = analysis("طالب نفس الاسم", 80);
    const b = analysis("طالب نفس الاسم", 90, "الرياضيات");
    b.wizard!.classes![0]!.name = "الرابع / ب";
    const contacts = [contact("طالب نفس الاسم"),{...contact("طالب نفس الاسم", "another"),grade:"السادس / أ"}];
    const payload = buildStudentLevelPayload(contacts,[a,b],[],null);
    expect(payload.cards.find(c=>c.grade==="رابع ١")?.scopes[0]?.subjects.map(s=>s.subject)).toEqual(["العلوم"]);
    expect(payload.cards.find(c=>c.grade==="سادس ١")?.scopes).toHaveLength(0);
  });

  it("يمنع ربط تهجئة بديلة عند اشتراك حسابي طالبين في الهوية نفسها", () => {
    const selected = [contact("حمود علي حمود السعوي", "one")];
    const directory = [...selected,contact("حمود بن علي حمود السعوي", "two")];
    const payload = buildStudentLevelPayload(selected,[analysis("حمود بن علي بن حمود السعوي",87)],[],null,directory);
    expect(payload.stats.withResults).toBe(0);
  });

  it("لا يدمج اسمين مصدرين مختلفين داخل تحليل واحد بعد إزالة بن", () => {
    const a = analysis("حمود بن علي حمود السعوي", 87);
    a.wizard!.classes![0]!.st.push({n:"حمود علي بن حمود السعوي",a:50,b:null});
    const payload = buildStudentLevelPayload([contact("حمود علي حمود السعوي")],[a],[],null);
    expect(payload.stats.withResults).toBe(0);
  });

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

  it("تعتمد حالة أحدث فترة فتختفي المتابعة عند إغلاق الخطة دون حذف القديم", () => {
    const first = analysis("طالب مستمر", 40);
    first.wizard!.info!.period = "p1";
    first.wizard!.plans = [{ type: "rem", status: "active", students: ["طالب مستمر"] }];
    const second = analysis("طالب مستمر", 55);
    second.id = "second";
    second.wizard!.info!.period = "p2";
    second.wizard!.plans = [{ type: "rem", status: "done", students: ["طالب مستمر"] }];
    const payload = buildStudentLevelPayload([contact("طالب مستمر")], [first, second], [{ student_name: "طالب مستمر", subject: "العلوم" }], null);
    expect(payload.cards[0]?.scopes[0]?.remedialSubjects).toEqual([]);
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
    expect(payload.cards[0]?.scopes[0]?.periodAverage).toBeNull();
    expect(payload.cards[0]?.scopes[0]?.level).toBe("");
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
