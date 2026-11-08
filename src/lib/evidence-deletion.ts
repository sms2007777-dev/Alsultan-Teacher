import { z } from "zod";

export const evidenceDeletionInput = z.object({
  id: z.string().uuid(),
  reason: z.string().trim().min(1, "اكتب سبب الحذف").max(1000, "السبب أطول من الحد المسموح"),
});

export function assertEvidenceOwner(ownerId: string, userId: string) {
  if (ownerId !== userId) throw new Error("يمكنك حذف شواهد حسابك فقط");
}