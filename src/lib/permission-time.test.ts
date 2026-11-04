import { describe, expect, it } from "vitest";
import { fixEndTime } from "./permission-time";

describe("fixEndTime", () => {
  it("treats 12:00 AM after a morning start as noon", () => {
    expect(fixEndTime("09:10", "00:00")).toBe("12:00");
  });
  it("treats 01:30 AM after a morning start as 1:30 PM", () => {
    expect(fixEndTime("10:00", "01:30")).toBe("13:30");
  });
  it("keeps a valid end time unchanged", () => {
    expect(fixEndTime("09:10", "11:00")).toBe("11:00");
  });
});
