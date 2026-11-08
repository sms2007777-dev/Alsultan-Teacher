import { describe, expect, it } from "vitest";
import { assertEvidenceOwner, evidenceDeletionInput } from "./evidence-deletion";

const id = "00000000-0000-4000-8000-000000000001";
describe("owner evidence deletion", () => {
  it("requires a nonblank reason", () => {
    expect(evidenceDeletionInput.safeParse({ id, reason: "  " }).success).toBe(false);
    expect(evidenceDeletionInput.parse({ id, reason: " شاهد مكرر " }).reason).toBe("شاهد مكرر");
  });
  it("permits only the owner, regardless of job", () => {
    expect(() => assertEvidenceOwner("owner", "other")).toThrow();
    expect(() => assertEvidenceOwner("owner", "owner")).not.toThrow();
  });
});