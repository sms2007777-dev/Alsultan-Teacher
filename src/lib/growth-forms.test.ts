import { describe, expect, it } from "vitest";
import { GROWTH_FORM_MAX_BYTES, growthFormCanPreview, growthFormFileProblem, growthFormMime } from "./growth-forms";

const file = (name: string, size = 1000, type = "") => ({ name, size, type });

describe("نماذج النمو المهني", () => {
  it.each(["نموذج.pdf", "نموذج.doc", "نموذج.docx", "نموذج.xls", "نموذج.xlsx", "نموذج.png", "نموذج.jpg", "نموذج.jpeg", "نموذج.webp", "نموذج.gif"])("يقبل %s", (name) => {
    expect(growthFormFileProblem(file(name))).toBeNull();
  });

  it("يرفض نوع ملف غير مدعوم", () => {
    expect(growthFormFileProblem(file("نموذج.exe"))).toBe("اختر ملف PDF أو Word أو Excel أو صورة");
  });

  it("يرفض الملف الأكبر من ٢٠ ميجابايت", () => {
    expect(growthFormFileProblem(file("نموذج.pdf", GROWTH_FORM_MAX_BYTES + 1))).toBe("حجم الملف يتجاوز ٢٠ ميجابايت");
  });

  it("يحدد نوع الملف من امتداده عندما لا يرسل المتصفح النوع", () => {
    expect(growthFormMime(file("نموذج.xlsx"))).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  });

  it("يتيح معاينة PDF والصور فقط", () => {
    expect(growthFormCanPreview("application/pdf")).toBe(true);
    expect(growthFormCanPreview("image/png")).toBe(true);
    expect(growthFormCanPreview("application/msword")).toBe(false);
  });
});
