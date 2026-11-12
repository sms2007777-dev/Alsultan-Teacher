export type AttendanceDayMode = "onsite" | "remote";
export function attendanceDayMode(value: unknown): AttendanceDayMode {
  return value === "remote" ? "remote" : "onsite";
}
export function attendancePresenceLabel(mode: AttendanceDayMode) {
  return mode === "remote" ? "حاضر عن بُعد" : "حاضر";
}