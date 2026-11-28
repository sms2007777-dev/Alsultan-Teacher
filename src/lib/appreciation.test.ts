import { describe, expect, it } from "vitest";
import { APPRECIATION, appreciation } from "./appreciation";

describe("عبارات الشكر عند التوقيع", () => {
  it("تقول عبارة الانتظار النص المعتمد حرفيًا", () => {
    expect(APPRECIATION.standby_signature).toBe("شكرًا لتعاونك وحرصك على استمرار تعلم الطلاب.");
    expect(appreciation("standby_signature")).toBe("شكرًا لتعاونك وحرصك على استمرار تعلم الطلاب.");
  });

  it("كل عبارة شكر موجهة للموقع وتنتهي بنقطة", () => {
    for (const [key, text] of Object.entries(APPRECIATION)) {
      expect(text.length, key).toBeGreaterThan(10);
      expect(text.endsWith("."), key).toBe(true);
    }
  });

  it("لا تُكرر عبارة الانتظار في بطاقة المعلم نفسها", () => {
    expect(APPRECIATION.standby_self).not.toBe(APPRECIATION.standby_signature);
  });
});
