import { describe, expect, it } from "vitest";
import { automaticAbsenceRecords, absenceRecordStatus, LEAVE_TYPES, projectAssembly, type LinkedAbsence } from "./attendance-links";

const absence: LinkedAbsence = { id: "a", teacher_id: "t", absence_date: "2026-11-12", excused: false };
const people = [{ id: "t", name: "اسم تجريبي", nid: "", position: "معلم", specialty: "", staff: false }];
describe("ارتباط سجلات الدوام", () => {
  it("يظهر الغياب تلقائيًا دون وجود مستند محفوظ", () => {
    const records = automaticAbsenceRecords([absence], [], people);
    expect(records).toHaveLength(1);
    expect(records[0]?.person_id).toBe("t");
    expect(records[0]?.record_date).toBe("2026-11-12");
  });
  it("لا يكرر الغياب المغطى بمساءلة محفوظة", () => {
    const existing = automaticAbsenceRecords([absence], [], people);
    expect(automaticAbsenceRecords([absence], existing, people)).toHaveLength(0);
  });
  it("لا ينشئ مساءلة للدورة التدريبية", () => {
    expect(automaticAbsenceRecords([{ ...absence, excused: true, excuse_note: "دورة تدريبية" }], [], people)).toHaveLength(0);
  });
  it.each(["إجازة مرضية", "إجازة اضطرارية", "إجازة مرافقة", "إجازة اعتيادية"])("يدعم نوع الإجازة %s", type => {
    expect(LEAVE_TYPES.includes(type)).toBe(true);
  });
  it("يعكس العذر الحالي على المساءلة السابقة", () => {
    const record = automaticAbsenceRecords([absence], [], people)[0];
    if (!record) throw new Error("missing record");
    expect(absenceRecordStatus(record, [{ ...absence, excused: true, excuse_note: "إجازة مرافقة" }])).toBe("بعذر — إجازة مرافقة");
  });
  it("يحفظ السبب اليدوي في حالة المساءلة", () => {
    const record = automaticAbsenceRecords([absence], [], people)[0];
    if (!record) throw new Error("missing record");
    expect(absenceRecordStatus(record, [{ ...absence, leave_uploaded: true, excuse_note: "إجازة خاصة معتمدة" }])).toBe("بعذر — إجازة خاصة معتمدة");
  });
  it("يبقي المساءلة الصادرة ويعكس العذر المسجل لاحقًا لنفس الشخص والتاريخ", () => {
    const record = automaticAbsenceRecords([absence], [], people)[0];
    if (!record) throw new Error("missing record");
    const saved = { ...record, id: "issued-record", values: { issued: "original" } };
    expect(absenceRecordStatus(saved, [absence])).toBe("بدون عذر");
    const current = [{ ...absence, excused: true, excuse_note: "إجازة مرضية" }];
    expect(absenceRecordStatus(saved, current)).toBe("بعذر — إجازة مرضية");
    expect(automaticAbsenceRecords(current, [saved], people)).toHaveLength(0);
    expect(saved.values).toEqual({ issued: "original" });
  });
  it("لا يطبق عذر تاريخ آخر على المساءلة", () => {
    const record = automaticAbsenceRecords([absence], [], people)[0];
    if (!record) throw new Error("missing record");
    expect(absenceRecordStatus(record, [absence, { ...absence, absence_date: "2026-11-13", excused: true }])).toBe("بدون عذر");
  });
  it("لا يخلط سجل الإداري والمعلم", () => {
    const existing = automaticAbsenceRecords([absence], [], people);
    expect(automaticAbsenceRecords([{ ...absence, is_staff: true }], existing, people)).toHaveLength(1);
  });
  it("يعكس التأخر الصباحي بعذر كعدم حضور مع إبقاء المصدر", () => {
    const lates = [{ teacher_id: "t", late_date: "2026-11-12", kind: "morning", excused: true }];
    expect(projectAssembly([], lates, [])).toEqual([{ teacher_id: "t", assembly_date: "2026-11-12", absent: true, inactive: false, excused: true }]);
    expect(lates[0]?.excused).toBe(true);
  });
  it("لا يحول الخروج المبكر إلى غياب عن الطابور", () => {
    expect(projectAssembly([], [{ teacher_id: "t", late_date: "2026-11-12", kind: "early_leave", excused: true }], [])).toHaveLength(0);
  });
  it("يحفظ حضور المتأخر اليدوي دون تغيير سجل تأخره", () => {
    const lates = [{ teacher_id: "t", late_date: "2026-11-12", kind: "morning", excused: true }];
    const saved = [{ teacher_id: "t", assembly_date: "2026-11-12", absent: false, inactive: false }];
    expect(projectAssembly(saved, lates, [])[0]).toEqual({ ...saved[0], excused: false });
    expect(lates).toEqual([{ teacher_id: "t", late_date: "2026-11-12", kind: "morning", excused: true }]);
    expect(saved[0]?.absent).toBe(false);
  });
  it("يبقي غياب الدوام غالبًا حتى مع تسجيل حضور الطابور يدويًا", () => {
    expect(projectAssembly([{ teacher_id: "t", assembly_date: "2026-11-12", absent: false, inactive: false }], [], [absence])[0]?.absent).toBe(true);
  });
  it("يحفظ حضور المتأخر غير الفعال في تقرير الطابور", () => {
    expect(projectAssembly([{ teacher_id: "t", assembly_date: "2026-11-12", absent: false, inactive: true }], [{ teacher_id: "t", late_date: "2026-11-12", kind: "morning", excused: false }], [])[0]?.inactive).toBe(true);
  });
  it("غياب الدوام يتقدم على التأخر في اليوم نفسه", () => {
    expect(projectAssembly([], [{ teacher_id: "t", late_date: "2026-11-12", kind: "morning", excused: true }], [absence])[0]?.excused).toBe(false);
  });
});
it('الدورة لا تحول حضور الطابور إلى غياب دوام', () => {
  const assembly = { teacher_id: 't', assembly_date: '2026-11-12', absent: false, inactive: false };
  expect(projectAssembly([assembly], [], [{ ...absence, excused: true, excuse_note: 'دورة تدريبية' }])).toEqual([assembly]);
});
