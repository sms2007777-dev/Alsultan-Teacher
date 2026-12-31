import { describe, expect, it } from 'vitest';
import { approvalKey, pendingRemedialPlans, signableRemedialPlans, type SignablePlan } from './pending-remedial-plans';
import type { AnalysisLike } from './results-progress';
const plan = (id: string, extra: Partial<SignablePlan> = {}): SignablePlan => ({ id, type: 'rem', title: 'خطة علاجية', ...extra });
const analysis = (id: string, plans: SignablePlan[], period = 'p1'): AnalysisLike => ({ id, subject: 'رياضيات', grade: 'الرابع', section: '١', exam_type: 'اختبار فتري', max_score: 60, students: [], created_at: '2026-12-01', wizard: { info: { period, year: '1448هـ', term: 'الأول' }, plans } });
const plansOf = (a: AnalysisLike): SignablePlan[] => a.wizard.plans;
const pending = (rows: AnalysisLike[], keys: string[] = []) => pendingRemedialPlans(rows, plansOf, new Set(keys));
describe('الخطط المنتظرة للتوقيع', () => {
  it('يعرض فقط الخطة العلاجية التي لا تحمل اعتمادًا', () => {
    expect(pending([analysis('a', [plan('new'), plan('approved')])], ['a:approved']).map(r => r.p.id)).toEqual(['new']);
  });
  it('يستبعد الدعم والإثرائية والخطة المغلقة', () => {
    expect(pending([analysis('a', [plan('support', { title: 'خطة دعم — طالب' }), plan('enrich', { type: 'enr' }), plan('closed', { closureDecision: 'تحققت الأهداف' })])])).toHaveLength(0);
  });
  it('لا يطلب إعادة توقيع الخطة المستمرة أو المرتبطة باعتماد سابق', () => {
    expect(pending([analysis('b', [plan('one', { continuedFromPeriod: 'p1' }), plan('two', { originAnalysisId: 'a' })])])).toHaveLength(0);
  });
  it('لا يعيد النسخة القديمة حين تكون الأحدث مستمرة أو مغلقة', () => {
    for (const extra of [{ continuedFromPeriod: 'p1' }, { closureDecision: 'تحققت الأهداف' }]) {
      const original = plan('one', { continuityKey: 'family' });
      expect(pending([analysis('a', [original]), analysis('b', [{ ...original, ...extra }], 'p2')])).toHaveLength(0);
    }
  });
  it('يحتفظ بخطط المواد المختلفة ذات رقم الخطة نفسه', () => {
    expect(pending([analysis('a', [plan('one')]), { ...analysis('b', [plan('one')]), subject: 'علوم' }])).toHaveLength(2);
  });
  it('يستبعد الاعتماد الموجود حتى لو اختلفت لقطة محتواه لأن المحرر يقفله', () => {
    const a = analysis('a', [plan('one', { title: 'عنوان معدل' })]);
    expect(pending([a], ['a:one'])).toHaveLength(0);
    expect(signableRemedialPlans([a], plansOf)).toHaveLength(1);
  });
  it('يصبح العدد صفرًا بعد اعتماد آخر خطة دون تعديلها', () => {
    const p = plan('one', { originAnalysisId: 'a' });
    const rows = [analysis('a', [p])]; const before = JSON.stringify(rows);
    expect(pending(rows)).toHaveLength(1);
    expect(pending(rows, [approvalKey('a', p)])).toHaveLength(0);
    expect(JSON.stringify(rows)).toBe(before);
  });
});
