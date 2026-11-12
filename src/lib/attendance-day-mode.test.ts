import { expect, it } from "vitest";
import { attendanceDayMode, attendancePresenceLabel } from "./attendance-day-mode";
it("يطبق الدوام عن بعد لليوم المختار", () => {
  expect(attendanceDayMode("remote")).toBe("remote");
  expect(attendancePresenceLabel("remote")).toBe("حاضر عن بُعد");
});
it("يبقي الأيام غير المحددة حضورية", () => {
  expect(attendanceDayMode(null)).toBe("onsite");
  expect(attendanceDayMode(undefined)).toBe("onsite");
  expect(attendancePresenceLabel("onsite")).toBe("حاضر");
});