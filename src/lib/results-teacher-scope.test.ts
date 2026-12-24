import { describe, expect, it } from "vitest";
import { teacherClassFill, teacherScopeOptions, type ScopeOption } from "./results-teacher-scope";

const o = (teacher: string, subject: string, grade: string, section: string): ScopeOption => ({ teacher, subject, grade, section });
describe("ربط المعلم بمادته وفصوله في تحليل النتائج", () => {
  it("معلم بمادة واحدة وفصل واحد يظهر فصله ومادته تلقائيًا", () => {
    expect(teacherClassFill([o("أحمد", "العلوم", "الرابع ابتدائي", "2")], ["أحمد"], { subject: "", grade: "" }))
      .toEqual({ subject: "العلوم", grade: "رابع ٢", classes: ["رابع ٢"] });
  });
  it("صف المجلد «الكل» يتحول إلى فصل المعلم الوحيد في ذلك الصف", () => {
    const opts = [o("أحمد", "العلوم", "الرابع ابتدائي", "3"), o("أحمد", "العلوم", "الخامس ابتدائي", "1")];
    expect(teacherClassFill(opts, ["أحمد"], { subject: "العلوم", grade: "رابع الكل" })).toEqual({ grade: "رابع ٣", classes: ["رابع ٣"] });
  });
  it("عدة فصول في الصف تصبح فصول التحليل مرتبة", () => {
    const opts = [o("أحمد", "الرياضيات", "الخامس ابتدائي", "4"), o("أحمد", "الرياضيات", "الخامس ابتدائي", "2")];
    expect(teacherClassFill(opts, ["أحمد"], { subject: "", grade: "" })).toEqual({ subject: "الرياضيات", grade: "خامس الكل", classes: ["خامس ٢", "خامس ٤"] });
  });
  it("لا يستبدل فصلًا حدده المستخدم ولا يخمّن عند تعدد المواد والصفوف", () => {
    const opts = [o("أحمد", "العلوم", "الرابع ابتدائي", "1"), o("أحمد", "الرياضيات", "السادس ابتدائي", "2")];
    expect(teacherClassFill(opts, ["أحمد"], { subject: "", grade: "" })).toEqual({});
    expect(teacherClassFill(opts, ["أحمد"], { subject: "العلوم", grade: "رابع ٢" })).toEqual({});
  });
  it("الجدول الدراسي هو المرجع مع توحيد اسم المادة ورمز الفصل", () => {
    const opts = teacherScopeOptions([o("أحمد", "العلوم", "الرابع ابتدائي", "1")], [o("أحمد", "دين", "الخامس", "ب"), o("سعد", "لغتي", "الثاني", "ب"), o("سعد", "لغتي", "الثاني", "ب")]);
    expect(opts).toHaveLength(2);
    expect(teacherClassFill(opts, ["أحمد"], { subject: "", grade: "" })).toEqual({ subject: "الدراسات الإسلامية", grade: "خامس ٢", classes: ["خامس ٢"] });
    expect(teacherClassFill(opts, ["سعد"], { subject: "", grade: "" })).toEqual({ subject: "اللغة العربية", grade: "ثاني ٢", classes: ["ثاني ٢"] });
  });
});
