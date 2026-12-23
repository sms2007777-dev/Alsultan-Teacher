import { describe, it, expect } from 'vitest';
import { actionComparison, compareRates, followupAlerts, impactStudents, kindForGap, teacherBoard, type Followup, type Gap, type RemedyAction } from './diagnostic-remedy';

const gap = (o: Partial<Gap> = {}): Gap => ({ test_id: 't', title: 'ت', subject: 'علوم', grade: 5, section: '1', outcome_id: 'a', prior: false, rate: 40, measured: 20, weak: 3, first_at: '2026-12-01T08:00:00Z', students: [], number: '١', text: 'ن', teachers: ['أحمد'], ...o });
const act = (o: Partial<RemedyAction> = {}): RemedyAction => ({ id: 'x', test_id: 't', title: 'ت', subject: 'علوم', grade: 5, section: '1', outcome_id: 'a', prior: false, number: '١', text: 'ن', kind: 'group', students: [{ id: 's1', name: 'سعد', rate: 20 }, { id: 's2', name: 'فهد', rate: 40 }, { id: 's3', name: 'علي', rate: 30 }], rate: 40, threshold: 50, responsible: 'أحمد', start_date: '2026-12-02', remeasure_date: '2026-12-16', status: 'active', version: 1, created_at: '2026-12-02T08:00:00Z', plans: {}, remeasure: null, after: [], ...o });
describe('العلاج والمتابعة', () => {
  it('نوع الإجراء المقترح يتبع تصنيف الخلل', () => {
    expect([kindForGap('general'), kindForGap('partial'), kindForGap('individual')]).toEqual(['reteach', 'group', 'individual']);
  });
  it('المقارنة: تحسّن أو ثابت أو تراجع، ومن وصل إلى الإتقان «متقن بعد العلاج»', () => {
    expect(compareRates(20, 40, 50).label).toBe('تحسّن');
    expect(compareRates(40, 40, 50).label).toBe('ثابت');
    expect(compareRates(40, 30, 50).label).toBe('تراجع');
    expect(compareRates(40, 50, 50).label).toBe('متقن بعد العلاج');
    expect(compareRates(40, null, 50).label).toBe('لم يُقَس بعد');
  });
  it('مقارنة الإجراء لكل طالب وللناتج على من قيسوا في المرتين', () => {
    const c = actionComparison(act({ after: [{ id: 's1', rate: 60 }, { id: 's2', rate: 40 }] }), 50);
    expect(c.rows.map((r) => r.label)).toEqual(['متقن بعد العلاج', 'ثابت', 'لم يُقَس بعد']);
    expect([c.measured, c.before, c.after, c.label, c.masteredAfter]).toEqual([2, 30, 50, 'متقن بعد العلاج', 1]);
  });
  it('تنبيه بعد أسبوع دون إجراء، وتنبيه عند تجاوز تاريخ إعادة القياس دون نتائج', () => {
    const data = { gaps: [gap(), gap({ outcome_id: 'b' })], actions: [act()] };
    expect(followupAlerts(data, '2026-12-07').map((a) => a.type)).toEqual([]);
    expect(followupAlerts(data, '2026-12-08').map((a) => a.type)).toEqual(['no-action']);
    expect(followupAlerts(data, '2026-12-17').map((a) => a.type)).toEqual(['overdue', 'no-action']);
    expect(followupAlerts({ gaps: [gap()], actions: [act({ after: [{ id: 's1', rate: 60 }] })] }, '2026-12-30')).toEqual([]);
  });
  it('لوحة الوكيل: الخلل والمعالَج والمتقن لكل معلم ومادة', () => {
    const data: Followup = { threshold: 50, manage: true, gaps: [gap(), gap({ outcome_id: 'b' }), gap({ outcome_id: 'c', teachers: [] })],
      actions: [act({ status: 'done', after: [{ id: 's1', rate: 80 }, { id: 's2', rate: 60 }] }), act({ id: 'y', outcome_id: 'b', status: 'done', after: [{ id: 's1', rate: 30 }] })] };
    expect(teacherBoard(data)).toEqual([{ teacher: 'غير مسند', subject: 'علوم', gaps: 1, treated: 0, mastered: 0 }, { teacher: 'أحمد', subject: 'علوم', gaps: 2, treated: 2, mastered: 1 }]);
  });
  it('قياس الأثر يأخذ من قيسوا قبل العلاج وبعده فقط', () => {
    expect(impactStudents(act({ after: [{ id: 's2', rate: 70 }] }))).toEqual([{ name: 'فهد', pre: '40', post: '70' }]);
  });
});
