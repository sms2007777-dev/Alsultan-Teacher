import { supabase } from "@/integrations/supabase/client";

export type MyIdentity = {
  teacherId: string | null;
  teacherName: string | null;
  staffPosition: string | null;
  jobTitle: string | null;
  displayName: string | null;
};

// هوية المستخدم (معلم/هيئة/ملف) تُطلب من عدة بطاقات في اللوحة نفسها؛
// طلب واحد مشترك مخزّن ٥ دقائق بدل ٤ طلبات مكررة عند كل فتح للوحة.
const TTL = 5 * 60_000;
let cache: { uid: string; at: number; promise: Promise<MyIdentity> } | null = null;

export function getMyIdentity(uid: string): Promise<MyIdentity> {
  if (cache && cache.uid === uid && Date.now() - cache.at < TTL) return cache.promise;
  const promise = (async (): Promise<MyIdentity> => {
    const [t, s, p] = await Promise.all([
      supabase.from("teachers").select("id, full_name").eq("user_id", uid).maybeSingle(),
      supabase.from("staff").select("position").eq("user_id", uid).maybeSingle(),
      supabase.from("profiles").select("display_name, job_title").eq("user_id", uid).maybeSingle(),
    ]);
    return {
      teacherId: t.data?.id ?? null,
      teacherName: t.data?.full_name ?? null,
      staffPosition: s.data?.position ?? null,
      jobTitle: p.data?.job_title ?? null,
      displayName: p.data?.display_name ?? null,
    };
  })();
  cache = { uid, at: Date.now(), promise };
  promise.catch(() => { if (cache?.promise === promise) cache = null; });
  return promise;
}
