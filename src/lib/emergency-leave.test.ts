import { describe, expect, it } from 'vitest';
import { emergencySummary, type AbsenceRow } from './emergency-leave';
const r = (d: string, note: string, up = true): AbsenceRow => ({ teacher_id: 't', absence_date: d, excused: true, excuse_note: note, leave_uploaded: up });
describe('رصيد الإجازة الاضطرارية', () => {
  it('خمسة أيام للعام الميلادي ويخصم المعتمد فقط', () => {
    const s = emergencySummary([r('2026-01-02', 'إجازة اضطرارية'), r('2026-02-02', 'اضطرارية'), r('2025-12-30', 'إجازة اضطرارية'), r('2026-03-01', 'إجازة مرضية')], 2026);
    expect(s.used).toBe(2); expect(s.remaining).toBe(3); expect(s.exhausted).toBe(false);
  });
  it('ينتهي الرصيد عند إتمام خمسة أيام', () => {
    const s = emergencySummary(['01', '02', '03', '04', '05'].map(d => r(`2026-01-${d}`, 'إجازة اضطرارية')), 2026);
    expect(s.remaining).toBe(0); expect(s.exhausted).toBe(true);
  });
  it('الأيام غير المرفوعة تظهر منفصلة ولا تخصم من الرصيد', () => {
    const s = emergencySummary([r('2026-04-01', 'إجازة اضطرارية', false), r('2026-04-02', '', false), r('2026-04-03', 'دورة تدريبية', false)], 2026);
    expect(s.used).toBe(0); expect(s.notUploaded).toHaveLength(2);
  });
});
