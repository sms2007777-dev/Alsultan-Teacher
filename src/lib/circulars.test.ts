import { describe, expect, it } from "vitest";
import { hasCircularContent } from "./circulars";

describe("official circular content", () => {
  it("accepts manual text without requiring a PDF", () => {
    expect(hasCircularContent({ content: "يرجى الالتزام بمواعيد الدوام." })).toBe(true);
    expect(hasCircularContent({ content: "  \n " })).toBe(false);
  });
  it("accepts multiple PDFs without manual text", () => {
    expect(hasCircularContent({ newFiles: [{ name: "first.pdf" }, { name: "second.pdf" }] })).toBe(true);
    expect(hasCircularContent({ newFiles: [] })).toBe(false);
  });
  it("preserves legacy file-based circulars", () => {
    expect(hasCircularContent({ file_path: "legacy/document.pdf" })).toBe(true);
  });
});