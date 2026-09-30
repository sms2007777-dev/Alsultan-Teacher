// مساعدات الحساب المشترك بين المعلم وعضو الهيئة الإدارية (نفس الشخص = نفس حساب الدخول).
type Role = "teacher" | "staff";
const TABLE = { teacher: "teachers", staff: "staff" } as const;

export async function findCounterpart(admin: any, other: Role, nationalId: string, email: string | null) {
  const { data } = await admin.from(TABLE[other]).select("id, user_id, email").eq("national_id", nationalId).limit(1);
  if (data?.[0]) return data[0] as { id: string; user_id: string | null; email: string | null };
  if (email) {
    const { data: d2 } = await admin.from(TABLE[other]).select("id, user_id, email").eq("email", email.toLowerCase()).limit(1);
    if (d2?.[0]) return d2[0] as { id: string; user_id: string | null; email: string | null };
  }
  return null;
}

// يربط صف الطرف الآخر (إن وُجد) بنفس حساب الدخول ويمنحه دوره.
export async function linkCounterpart(admin: any, other: Role, nationalId: string, uid: string) {
  await admin.from(TABLE[other]).update({ user_id: uid }).eq("national_id", nationalId).is("user_id", null);
  const { data } = await admin.from(TABLE[other]).select("id").eq("national_id", nationalId).eq("user_id", uid).limit(1);
  if (data?.length) await admin.from("user_roles").upsert({ user_id: uid, role: other }, { onConflict: "user_id,role", ignoreDuplicates: true });
}

// هل يوجد صف آخر في الجدول المقابل يستخدم نفس الحساب؟
export async function sharedWith(admin: any, other: Role, uid: string) {
  const { data } = await admin.from(TABLE[other]).select("id").eq("user_id", uid).limit(1);
  return Boolean(data?.length);
}
