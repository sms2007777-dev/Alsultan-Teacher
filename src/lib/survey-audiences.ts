export type Audience = "teacher" | "staff" | "counselor" | "activity";

// جمع: يُستخدم في العناوين والتقارير
export const AUD: Record<string, string> = { teacher: "المعلمين", staff: "الإداريين", counselor: "الموجه الطلابي", activity: "رائد النشاط" };
// مفرد: يُحفظ كصفة للمستجيب
export const AUD_ROLE: Record<string, string> = { teacher: "معلم", staff: "إداري", counselor: "موجه طلابي", activity: "رائد نشاط" };
// كلمات تطابق المسمى الوظيفي في بيانات الهيئة الإدارية
export const AUD_POSITION_KEYS: Record<string, string[]> = { counselor: ["موجه"], activity: ["رائد"] };
export const ALL_AUDIENCES: Audience[] = ["teacher", "staff", "counselor", "activity"];
