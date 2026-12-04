import { createFileRoute } from "@tanstack/react-router";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { normalizeWhatsAppPhone } from "@/lib/communication";
import { loadStudentLevelSource } from "@/lib/student-level-query";

const COOKIE = "sultan_student_level";
const phoneSchema = z.object({ phone: z.string().trim().min(5).max(40) });
const secureHeaders = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
async function sha256(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))).map(b => b.toString(16).padStart(2, "0")).join("");
}
function newToken() { return crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", ""); }
function requestIp(request: Request) {
  return (request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown").trim().slice(0, 100);
}
function cookieOptions(request: Request) {
  return { httpOnly: true, secure: new URL(request.url).protocol === "https:", sameSite: "lax" as const, maxAge: 1800, path: "/" };
}

export const Route = createFileRoute("/api/public/student-level")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let input: z.infer<typeof phoneSchema>;
        try { input = phoneSchema.parse(await request.json()); }
        catch { return Response.json({ ok: false, message: "أدخل رقم الجوال المسجل لدى المدرسة." }, { status: 400, headers: secureHeaders }); }
        const phone = normalizeWhatsAppPhone(input.phone) ?? "";
        const token = newToken();
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.rpc("student_level_access", {
          _token_hash: await sha256(token), _phone: phone,
          _phone_hash: await sha256(phone || input.phone.trim()), _ip_hash: await sha256(requestIp(request)),
        });
        const result = data as { ok?: boolean; reason?: string } | null;
        if (error || !result?.ok) {
          const limited = result?.reason === "rate_limited";
          return Response.json({ ok: false, message: limited ? "محاولات كثيرة؛ انتظر ١٥ دقيقة ثم حاول مرة أخرى." : "تعذر الدخول. تأكد من رقم الجوال المسجل لدى المدرسة." }, { status: limited ? 429 : 401, headers: secureHeaders });
        }
        setCookie(COOKIE, token, cookieOptions(request));
        return Response.json({ ok: true }, { headers: secureHeaders });
      },
      GET: async ({ request }) => {
        const token = getCookie(COOKIE);
        if (!token || !/^[a-f0-9]{64}$/.test(token)) return Response.json({ message: "انتهت الجلسة؛ أدخل رقم الجوال مرة أخرى." }, { status: 401, headers: secureHeaders });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: phone, error } = await supabaseAdmin.rpc("student_level_session", { _token_hash: await sha256(token) });
        if (error || !phone) return Response.json({ message: "انتهت الجلسة؛ أدخل رقم الجوال مرة أخرى." }, { status: 401, headers: secureHeaders });
        const payload = await loadStudentLevelSource(supabaseAdmin, phone);
        return Response.json(payload, { headers: secureHeaders });
      },
      DELETE: async ({ request }) => {
        const token = getCookie(COOKIE);
        if (token && /^[a-f0-9]{64}$/.test(token)) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await supabaseAdmin.rpc("student_level_logout", { _token_hash: await sha256(token) });
        }
        deleteCookie(COOKIE, { path: "/" });
        return Response.json({ ok: true }, { headers: secureHeaders });
      },
    },
  },
});
