import { describe, expect, it } from "vitest";
import { compareStandings, correctGameAnswer, competitionUrl, competitionDeadline } from "./direction-competition";
import { createDirectionQuestions, createCipherQuestions } from "./direction-challenge";

describe("المسابقات والمتصدرون", () => {
  it("يستمد المؤقت من موعد انتهاء السؤال ويخصم زمن الاتصال", () => {
    const deadline = competitionDeadline(1000, 50000, 35000);
    expect(deadline - 3000).toBe(13000);
    expect(competitionDeadline(1000, 30000, 35000)).toBe(1000);
  });
  it("يقدم الأعلى نقاطًا ولو كان أبطأ", () => {
    const a = { id: "a", participant_name: "أحمد", score: 200, elapsed_ms: 9000 };
    const b = { id: "b", participant_name: "علي", score: 100, elapsed_ms: 1000 };
    expect(compareStandings(a, b)).toBeLessThan(0);
  });
  it("يفصل تساوي النقاط بالأقل وقتًا", () => {
    const a = { id: "a", participant_name: "أحمد", score: 200, elapsed_ms: 2000 };
    const b = { id: "b", participant_name: "علي", score: 200, elapsed_ms: 1000 };
    expect([a, b].sort(compareStandings).map((row) => row.participant_name)).toEqual(["علي", "أحمد"]);
  });
  it("يخصص رابطًا مستقلًا لكل مسابقة", () => {
    expect(competitionUrl({ id: "a", title: "أ", timed: true })).not.toBe(competitionUrl({ id: "b", title: "ب", timed: false }));
  });
  it("يتحقق من الإجابة ولا يقبل نقاطًا بدلها", () => {
    const question = createDirectionQuestions(() => 0)[0]!;
    expect(correctGameAnswer(question, 0)).toBe(true);
    expect(correctGameAnswer(question, 1500)).toBe(false);
    expect(correctGameAnswer(question, null)).toBe(false);
  });
  it("يتحقق من الشفرة بحروف عربية مكافئة", () => {
    const question = createCipherQuestions(() => 0)[0]!;
    expect(correctGameAnswer(question, "كن مستعداً")).toBe(true);
    expect(correctGameAnswer(question, "خطأ")).toBe(false);
  });
});