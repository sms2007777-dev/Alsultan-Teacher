import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  middleware: vi.fn(),
  registeredMiddleware: [] as unknown[],
  adminFrom: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: (middlewares: unknown[]) => {
      mocks.registeredMiddleware = middlewares;
      mocks.middleware(middlewares);
      return { handler: (handler: unknown) => handler };
    },
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: "auth-required" }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.adminFrom } }));

import { ensureAdminHandler } from "./admin-bootstrap.functions";
const invoke = ensureAdminHandler as unknown as (input: { context: { userId: string; supabase: { rpc: ReturnType<typeof vi.fn> } } }) => Promise<unknown>;

describe("admin bootstrap authorization", () => {
  beforeEach(() => { mocks.adminFrom.mockClear(); });

  it("registers authentication middleware", () => {
    expect(mocks.registeredMiddleware).toEqual(["auth-required"]);
  });

  it.each([
    { data: false, error: null },
    { data: null, error: null },
    { data: true, error: new Error("role lookup failed") },
  ])("rejects non-admins and failed role checks before privileged access: %j", async (result) => {
    const rpc = vi.fn().mockResolvedValue(result);
    await expect(invoke({ context: { userId: "caller", supabase: { rpc } } })).rejects.toThrow("غير مصرح");
    expect(rpc).toHaveBeenCalledWith("has_role", { _user_id: "caller", _role: "admin" });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });
});