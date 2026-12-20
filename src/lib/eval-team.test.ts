import { describe, it, expect } from 'vitest';
import { sortTeam, teamCsv, teamFlags, type EvalTeamRow } from './eval-team';
const row = (values: Partial<EvalTeamRow> = {}): EvalTeamRow => ({ user_id: 'a', name: 'أحمد', job_title: 'معلم', assigned: 4, started: 3, covered: 2, submitted: 1, approved: 0, returned: 1, overdue: 2, files: 2, last_activity: null, last_entry: null, ...values });
describe('لوحة الفريق', () => {
  it('تميّز عدم رفع الشواهد دون مساواة صفر الاعتماد بصفر الملفات', () => { expect(teamFlags(row()).noEvidence).toBe(false); expect(teamFlags(row({ files: 0 })).noEvidence).toBe(true); });
  it('الغياب أكثر من سبعة أيام وليس سبعة بالضبط', () => { const now = Date.parse('2026-12-20T12:00:00Z'); expect(teamFlags(row({ last_entry: '2026-12-13T12:00:00Z' }), now).inactive).toBe(false); expect(teamFlags(row({ last_entry: '2026-12-13T11:59:59Z' }), now).inactive).toBe(true); });
  it('الدخول غير المسجل ليس غيابًا مؤكّدًا', () => { expect(teamFlags(row())).toMatchObject({ inactive: false, unknownEntry: true }); });
  it('يفرز الأعداد رقميًا في الاتجاهين دون تعديل المصدر', () => { const rows = [row({ assigned: 10 }), row({ user_id: 'b', assigned: 2 })]; expect(sortTeam(rows, 'assigned', 'asc').map(r => r.assigned)).toEqual([2, 10]); expect(sortTeam(rows, 'assigned', 'desc').map(r => r.assigned)).toEqual([10, 2]); expect(rows[0]?.assigned).toBe(10); });
  it('يفرز التواريخ ويضع المجهول أخيرًا في الاتجاهين', () => { const rows = [row(), row({ user_id: 'b', last_activity: '2026-12-10T10:00:00Z' }), row({ user_id: 'c', last_activity: '2026-12-20T10:00:00Z' })]; expect(sortTeam(rows, 'last_activity', 'desc').map(r => r.user_id)).toEqual(['c','b','a']); expect(sortTeam(rows, 'last_activity', 'asc').map(r => r.user_id)).toEqual(['b','c','a']); });
  it('التصدير يشمل كل الأعمدة ويحمي نصوص صيغ الجداول', () => { const csv = teamCsv([row({ name: '=1+1' })]); expect(csv.startsWith('\uFEFF')).toBe(true); expect(csv).toContain('"\'=1+1"'); expect(csv).toContain('المعاد للاستكمال'); expect(csv).toContain('آخر دخول'); });
});
