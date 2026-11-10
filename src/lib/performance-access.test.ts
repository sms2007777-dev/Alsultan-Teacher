import { expect, it } from "vitest";
import { performanceCategories } from "./performance-access";
it("shows teachers only their teacher category", () => { expect(performanceCategories(true, "", "معلم")).toEqual(["teacher"]); });
it("shows assigned staff category without unrelated categories", () => { expect(performanceCategories(false, "وكيل المدرسة", "")).toEqual(["deputy"]); });
it("keeps both verified jobs for dual-role users", () => { expect(performanceCategories(true, "رائد النشاط", "معلم")).toEqual(["activity", "teacher"]); });
it("does not invent a category for unassigned staff", () => { expect(performanceCategories(false, "إداري", "")).toEqual([]); });