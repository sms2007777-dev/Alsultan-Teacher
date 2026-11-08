import { describe, expect, it } from "vitest";
import { normalizeClass, timetableClassKey, timetableErrors, type TimetableSlot } from "./school-timetable";
const slot: TimetableSlot = { id: "1", teacher_id: "t1", day: 0, period: 1, subject: "رياضيات", grade: "الأول", section: "أ" };
describe("جداول الفصول المشتركة", () => {
  it("يوحد أول أ وأول ١", () => expect(timetableClassKey(slot)).toBe(timetableClassKey({ grade: "أول", section: "١" })));
  it("يوحد أول ب إلى أول ٢", () => expect(normalizeClass("أول", "ب")).toEqual({ grade: "الأول", section: "٢" }));
  it("يوحد سادس ب إلى سادس ٢", () => expect(normalizeClass("سادس", "ب")).toEqual({ grade: "السادس", section: "٢" }));
  it("يمنع معلمين للفصل في الحصة نفسها", () => expect(timetableErrors([slot], [{ ...slot, id: undefined, teacher_id: "t2", section: "1" }], [])).toHaveLength(1));
  it("يمنع حصتين للمعلم نفسه", () => expect(timetableErrors([slot], [{ ...slot, id: undefined, grade: "الثاني" }], [])).toHaveLength(1));
  it("يسمح باستبدال الحصة من جدول الفصل", () => expect(timetableErrors([slot], [{ ...slot, teacher_id: "t2" }], ["1"])).toEqual([]));
  it("لا يحذف تعارض الاستيراد المكرر بصمت", () => expect(timetableErrors([], [slot, slot], [])).not.toEqual([]));
});