import { describe, it, expect } from "vitest";
import { change, level, pct } from "./impact";

describe("قياس الأثر", () => {
  it("18 و30 من 40 = 45٪ و75٪ وتحسّن 30 نقطة و66.7٪", () => {
    expect(pct(18, 40)).toBe(45);
    expect(pct(30, 40)).toBe(75);
    expect(change(45, 75)).toEqual({ points: 30, rel: 66.7 });
  });
  it("مستويات الأثر الافتراضية 15 و5", () => {
    expect(level(15)).toBe("أثر مرتفع");
    expect(level(10)).toBe("أثر متوسط");
    expect(level(3.3)).toBe("أثر محدود");
    expect(level(0)).toBe("دون تغيير");
    expect(level(-2)).toBe("أثر عكسي");
  });
  it("اتجاه الانخفاض يحسب النزول تحسّنًا", () => {
    expect(change(15, 7.5, "down").points).toBe(7.5);
  });
});
