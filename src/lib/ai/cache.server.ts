// تخزين مؤقت لنتائج الذكاء الاصطناعي: الطلب المطابق تمامًا يُعاد من الحفظ دون استهلاك رصيد (٣٠ يومًا)
const TTL = 30 * 864e5;

async function keyOf(parts: unknown): Promise<string | null> {
  const raw = JSON.stringify(parts);
  if (raw.length > 20_000_000) return null;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function cachedAi<T>(parts: unknown, run: () => Promise<T>, ok: (v: T) => boolean = () => true): Promise<T> {
  let key: string | null = null;
  let admin: any = null;
  try {
    key = await keyOf(parts);
    if (key) {
      admin = (await import("@/integrations/supabase/client.server")).supabaseAdmin;
      const { data } = await admin.from("ai_cache").select("response,created_at").eq("key", key).maybeSingle();
      if (data?.response && Date.now() - new Date(data.created_at).getTime() < TTL) return JSON.parse(data.response) as T;
    }
  } catch { key = null; }
  const value = await run();
  if (key && admin && ok(value)) {
    await admin.from("ai_cache").upsert({ key, response: JSON.stringify(value), created_at: new Date().toISOString() }).then(() => {}, () => {});
  }
  return value;
}
