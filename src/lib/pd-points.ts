/** نقاط التطوير المهني التراكمية: مصدر واحد تستخدمه شاشة المتابعة السنوية وحساب المعلم ومحرك التحفيز. */
export const PD_ANNUAL_TARGET = 25;
export const PD_POINTS = { perHour: 1, achievedBonus: 10, perCommunity: 3 } as const;
/** عدد النقاط الذي يُعتبر الدرجة الكاملة لمؤشر التحفيز. */
export const PD_POINTS_TARGET = PD_ANNUAL_TARGET * PD_POINTS.perHour + PD_POINTS.achievedBonus + 2 * PD_POINTS.perCommunity;

export function pdPoints(hours: number, communities: number) {
  return Math.round(hours * PD_POINTS.perHour + (hours >= PD_ANNUAL_TARGET ? PD_POINTS.achievedBonus : 0) + communities * PD_POINTS.perCommunity);
}

type Meet = { leader_id: string | null; member_ids: string[] | null; meeting_date?: string | null; completed_at?: string | null; status?: string };
/** هل الاجتماع ضمن السنة الميلادية؟ يعتمد تاريخ الإنجاز ثم تاريخ الاجتماع. */
export const inYear = (m: Meet, year: number) => String(m.completed_at ?? m.meeting_date ?? "").startsWith(String(year));
export const participates = (m: Meet, id: string) => m.leader_id === id || (m.member_ids ?? []).includes(id);
