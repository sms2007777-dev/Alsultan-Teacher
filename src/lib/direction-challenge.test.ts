import { describe, expect, it } from "vitest";
import { ALPHABET, angularDifference, ar, arrowCode, caesarCipher, coordinateCipher, createCipherQuestions, createDirectionQuestions, createPath, directionOptions, normalizeCipher, numberCipher, pathPoints, rankFor, scoreAnswer, weakestAdvice, participantName, answerElapsed } from "./direction-challenge";

function seeded(seed = 7) {
  let value = seed;
  return () => { value = (value * 16807) % 2147483647; return (value - 1) / 2147483646; };
}

describe("تحدي الاتجاهات", () => {
  it("يعرض الأرقام بالأرقام الهندية", () => {
    expect(ar(104)).toBe("١٠٤");
  });
  it("يحسب النقاط ومكافأة السرعة ولا يمنح نقاطًا للخطأ", () => {
    expect(scoreAnswer(true, 15, 30)).toBe(125);
    expect(scoreAnswer(true, 0, 30)).toBe(100);
    expect(scoreAnswer(true, 40, 30)).toBe(150);
    expect(scoreAnswer(false, 30, 30)).toBe(0);
  });
  it("ينتج أربعة اتجاهات مختلفة تشمل الإجابة الصحيحة", () => {
    const options = directionOptions(90, seeded());
    expect(options).toHaveLength(4);
    expect(new Set(options.map((option) => option.angle)).size).toBe(4);
    expect(options.some((option) => option.angle === 90)).toBe(true);
  });
  it("يبني المسارات داخل الشبكة ولا يعود لنقطة البداية", () => {
    const rng = seeded(19);
    for (const kind of ["main", "diagonal", "arrows"] as const) {
      for (let index = 0; index < 30; index += 1) {
        const path = createPath(kind, rng);
        expect(pathPoints(path).at(-1)).toEqual(path.end);
        expect(path.end).not.toEqual(path.start);
        expect(pathPoints(path).every((point) => point.x >= 0 && point.x < 6 && point.y >= 0 && point.y < 6)).toBe(true);
        expect(path.moves.every((move, moveIndex) => moveIndex === 0 || move.name !== path.moves[moveIndex - 1]?.name)).toBe(true);
      }
    }
  });
  it("ينشئ عشرة أسئلة بالتوزيع المطلوب", () => {
    const questions = createDirectionQuestions(seeded());
    expect(questions).toHaveLength(10);
    expect(questions.map((question) => question.kind)).toEqual(["compass", "compass", "compass", "sun", "sun", "sun", "path", "path", "rotate", "rotate"]);
  });
  it("يقبل دوران السهم بفارق ١٢ درجة ويرفض الأكثر", () => {
    expect(angularDifference(358, 0)).toBe(2);
    expect(angularDifference(102, 90)).toBe(12);
    expect(angularDifference(103, 90)).toBe(13);
  });
});

describe("تحدي الشفرات", () => {
  it("يوحّد الحروف والأرقام قبل مقارنة الإجابة", () => {
    expect(normalizeCipher("  إجابَة   ٤٠  ")).toBe("اجابه 40");
    expect(normalizeCipher("عد الى نقطه الانطلاق")).toBe(normalizeCipher("عد إلى نقطة الانطلاق"));
  });
  it("يشفّر بترتيب الأبجدية وقيصر والإحداثيات", () => {
    expect(ALPHABET).toHaveLength(28);
    expect(numberCipher("كن")).toBe("٢٢-٢٥");
    expect(caesarCipher("سر 40")).toBe("ضش 40");
    expect(coordinateCipher("ابحث")).toBe("١١-١٢-١٦-١٤");
  });
  it("ينشئ الرسائل الأربع بأنواعها المطلوبة", () => {
    const questions = createCipherQuestions(seeded());
    expect(questions.map((question) => question.kind)).toEqual(["numberCipher", "caesar", "coordinate", "arrows"]);
    const arrows = questions[3];
    expect(arrows?.kind).toBe("arrows");
    if (arrows?.kind === "arrows") expect(arrowCode(arrows.path)).toBe(arrows.encoded);
  });
});

describe("النتيجة", () => {
  it("يطلب اسمًا غير فارغ ويضبط طوله", () => {
    expect(participantName("   ")).toBe("");
    expect(participantName("  أحمد   علي  ")).toBe("أحمد علي");
    expect(participantName("ا".repeat(50))).toHaveLength(40);
  });
  it("يحسب وقت الإجابات فقط ويقفل وقت السؤال عند انقضاء مدته", () => {
    expect(answerElapsed(1000, 2500, 15)).toBe(1500);
    expect(answerElapsed(1000, 21000, 15)).toBe(15000);
    expect(answerElapsed(1000, 21000, Infinity)).toBe(20000);
  });
  it("يمنح الرتب بحسب نسبة النقاط", () => {
    expect(rankFor("questions", 1200, 10)).toBe("بوصلة اليوم");
    expect(rankFor("questions", 825, 10)).toBe("دليل الطليعة");
    expect(rankFor("questions", 450, 10)).toBe("كشاف متقدم");
    expect(rankFor("ciphers", 450, 4)).toBe("كاسر الشفرات");
    expect(rankFor("ciphers", 270, 4)).toBe("ضابط الاتصال");
  });
  it("يقترح نصيحة لأكثر نوع أخطأ فيه المشارك", () => {
    expect(weakestAdvice({ "الشمس": 2, "قيصر": 1 })).toContain("موقع الشمس");
    expect(weakestAdvice({})).toBe("لم تخطئ في أي سؤال. أحسنت!");
  });
});
