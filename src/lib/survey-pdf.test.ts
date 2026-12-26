import { describe, it, expect } from "vitest";
import { parseSurveyPdfDraft, toggleSurveyAudience, validateSurveyPdfFile } from "./survey-pdf";

describe("استيراد الاستبانة", () => {
  it("يحافظ على العنوان والبند وخيارات المقياس الثلاثي", () => {
    const draft = parseSurveyPdfDraft({ title: "رضا الطلاب", intro: "", questions: [{ text: "أستمتع بالتعلم", axis: "التعلم", type: "choice", options: ["دائمًا", "أحيانًا", "أبدًا"] }] });
    expect(draft.title).toBe("رضا الطلاب");
    expect(draft.questions[0]?.text).toBe("أستمتع بالتعلم");
    expect(draft.questions[0]?.options).toEqual(["دائمًا", "أحيانًا", "أبدًا"]);
  });
  it("لا يختلق بنودًا عند الاستخراج الفارغ", () => {
    expect(() => parseSurveyPdfDraft({ title: "", intro: "", questions: [] })).toThrow();
  });
  it("يعطي معرفات مستقلة للبنود ولا خيارات للمفتوح", () => {
    const source = { title: "استبانة", intro: "", questions: [{ text: "مقترحاتك", axis: "", type: "text", options: ["نعم"] }] };
    const a = parseSurveyPdfDraft(source), b = parseSurveyPdfDraft(source);
    expect(a.questions[0]?.id).not.toBe(b.questions[0]?.id);
    expect(a.questions[0]?.options).toEqual([]);
  });
  it("يحافظ على خيار لا أعلم في المقياس دون تحويله إلى قيمة عددية", () => {
    const options = ["موافق بشدة", "موافق", "محايد", "غير موافق", "غير موافق بشدة", "لا أعلم"];
    const draft = parseSurveyPdfDraft({ title: "قياس الأثر", intro: "", questions: [{ text: "يشعر ابني بالأمان", axis: "الرضا", type: "scale", options }] });
    expect(draft.questions[0]?.options).toEqual(options);
  });
  it("يرفض غير PDF والحجم الزائد", () => {
    expect(() => validateSurveyPdfFile({ name: "survey.txt", size: 100 })).toThrow();
    expect(() => validateSurveyPdfFile({ name: "survey.pdf", size: 13 * 1024 * 1024 })).toThrow();
    expect(() => validateSurveyPdfFile({ name: "survey.pdf", size: 100 })).not.toThrow();
  });
  it("يختار عدة فئات ويحافظ على الفئة اليدوية", () => {
    expect(toggleSurveyAudience("المتطوعون", "الطلاب")).toBe("المتطوعون، الطلاب");
    expect(toggleSurveyAudience("المتطوعون، الطلاب", "الطلاب")).toBe("المتطوعون");
  });
});