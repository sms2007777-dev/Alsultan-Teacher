import type { ParentCardDraft, CardApproval, automaticCardMeasurement } from './parent-cards';
import type { RemedialOfficial } from './remedial-official';
export type ParentFollowup = {
  student: string; subject: string; grade: string; school: string; title: string;
  official: RemedialOfficial; draft: ParentCardDraft;
  measurement: ReturnType<typeof automaticCardMeasurement>;
  approval: Pick<CardApproval, 'teacher_name' | 'signature' | 'approved_at'>;
  issuedAt: string;
};
export function followupMessage(s: ParentFollowup, url: string) {
  const m = s.measurement;
  const progress = m.delta === null ? 'بانتظار اختبار آخر لقياس التقدم.' : `${m.delta > 0 ? 'تحسن' : m.delta < 0 ? 'تراجع' : 'ثبات'} ${Math.abs(m.delta)} نقطة مئوية وفق درجات الاختبارات الفعلية.`;
  return [`ولي أمر الطالب ${s.student}، السلام عليكم ورحمة الله وبركاته.`, `متابعة الخطة العلاجية في مادة ${s.subject}.`, `الهدف: ${s.draft.goal}`, ...s.official.goals.filter(g => g.skill.trim()).map(g => `المهارة: ${g.skill} · الهدف: ${g.target || 'لم يحدد بعد'}`), progress, s.draft.encouragement, `الخطة والمتابعة ورمز QR:\n${url}`, 'الرابط خاص بولي الأمر؛ يرجى عدم تداوله.'].join('\n');
}
export function validShare(expiresAt: string, revokedAt: string | null, now: number) { return !revokedAt && Date.parse(expiresAt) > now; }