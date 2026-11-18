import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("إزالة مكلف من دور التقويم", () => {
  const sql = readFileSync("drizzle/migrations/0175_eval_member_removal_revokes_requirements.sql", "utf8");
  it("تطبق الإلغاء عند حذف الشخص أو تغيير ارتباطه", () => {
    expect(sql).toMatch(/AFTER DELETE OR UPDATE OF role_id,user_id ON public\.eval_role_members/);
    expect(sql).toContain("q.role_id=OLD.role_id AND a.user_id=OLD.user_id");
    expect(sql).toContain("DELETE FROM public.eval_assignees");
  });
  it("لا تحذف الشواهد ولا تغير حالة الاعتماد", () => {
    expect(sql).not.toMatch(/(?:DELETE FROM|UPDATE) public\.eval_evidence/);
    expect(sql).not.toMatch(/UPDATE public\.eval_requirements/);
  });
});