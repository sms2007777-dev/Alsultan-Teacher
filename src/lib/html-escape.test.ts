import { describe, expect, it } from "vitest";
import { escapeHtml } from "./html-escape";

describe("HTML export text encoding", () => {
  it("neutralizes elements and event handlers", () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  });
  it("neutralizes table breakouts and attribute quotes", () => {
    expect(escapeHtml('</td><script>alert(1)</script>\'&')).toBe("&lt;/td&gt;&lt;script&gt;alert(1)&lt;/script&gt;&#39;&amp;");
  });
  it("preserves Arabic text and handles absent values", () => {
    expect(escapeHtml("رياضيات — الأول ١")).toBe("رياضيات — الأول ١");
    expect(escapeHtml(undefined)).toBe("");
    expect(escapeHtml(1)).toBe("1");
  });
});