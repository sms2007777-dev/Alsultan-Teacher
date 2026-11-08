import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertEvidenceOwner, evidenceDeletionInput } from "./evidence-deletion";

export const deleteOwnEvidence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => evidenceDeletionInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const found = await supabase.from("perf_evidence").select("user_id,path,mime,category").eq("id", data.id).single();
    if (found.error || !found.data) throw new Error("الشاهد غير متاح؛ حدّث الصفحة");
    const evidence = found.data;
    assertEvidenceOwner(evidence.user_id, userId);
    if (!evidence.path.startsWith(`${userId}/`) || !["principal", "deputy", "counselor", "activity", "teacher"].includes(evidence.category)) throw new Error("الشاهد غير متاح للحذف من هنا");
    const bucket = supabase.storage.from("perf-evidence");
    const backup = await bucket.download(evidence.path);
    if (backup.error || !backup.data) throw new Error("تعذّر التحقق من ملف الشاهد؛ لم يُحذف");
    const removed = await bucket.remove([evidence.path]);
    if (removed.error) throw new Error("تعذّر حذف الملف؛ حاول مرة أخرى");
    const deleted = await supabase.rpc("delete_own_performance_evidence", { _id: data.id, _reason: data.reason });
    if (deleted.error) {
      const restored = await bucket.upload(evidence.path, backup.data, { contentType: evidence.mime || backup.data.type, upsert: false });
      if (restored.error) throw new Error("تعذّر إكمال الحذف وإعادة الملف؛ أبلغ مدير المنصة");
      throw new Error("تعذّر حفظ سبب الحذف؛ بقي الشاهد محفوظًا");
    }
    return { id: data.id };
  });