import { describe, expect, it } from 'vitest';
import { teacherFollowupRows, type FollowupAnalysis } from './teacher-followup';
const teacher = { id: 't1', full_name: 'معلم واحد', specialization: 'رياضيات' };
const calendar = { first_week_start: '2026-11-01', total_weeks: 4, holidays: [] };
const source: FollowupAnalysis = { id: 'a1', subject: 'رياضيات', grade: 'ثالث', section: '1', exam_type: 'اختبار', max_score: 100, thresholds: { struggling: 50 }, students: [], teacher_ids: ['t1'], wizard: { info: { year: '١٤٤٨هـ' }, set: { max: 100, pass: 50 }, classes: [{ name: '1', st: [{ n: 'طالب', a: 45 }] }], plans: [{ id: 'r', type: 'rem', title: 'خطة علاجية', students: ['طالب'] }, { id: 's', type: 'rem', title: 'خطة دعم طالب', students: ['طالب آخر'] }, { id: 'e', type: 'enr', title: 'إثراء', students: ['متفوق'] }] } };
const project = (analyses = [source], absences: Parameters<typeof teacherFollowupRows>[2] = []) => teacherFollowupRows([teacher, { ...teacher, id: 't2' }], analyses, absences, calendar, '1448', '2026-11-01', '2026-11-12', '2026-11-15');
describe('teacher follow-up', () => {
  it('separates actual remedial and support plans without generating plans from scores', () => {
    const row = project()[0];
    expect(row?.remedial.map(p => p.id)).toEqual(['r']);
    expect(row?.support.map(p => p.id)).toEqual(['s']);
    expect(project([{ ...source, wizard: { ...source.wizard, plans: [] } }])[0]?.remedial).toHaveLength(0);
  });
  it('attributes only linked teacher IDs, never other teachers data', () => {
    expect(project()[0]?.results[0]?.average).toBe(45);
    expect(project()[1]?.results).toHaveLength(0);
    expect(project()[1]?.support).toHaveLength(0);
  });
  it('keeps academic years separate', () => {
    expect(project([{ ...source, wizard: { ...source.wizard, info: { year: '1447' } } }])[0]?.results).toHaveLength(0);
  });
  it('excludes uploaded leave and training from actual absence while retaining their details', () => {
    const rows = project([source], ['2026-11-01', '2026-11-02', '2026-11-03'].map((date, i) => ({ teacher_id: 't1', absence_date: date, excused: i === 2, excuse_note: i === 2 ? 'دورة تدريبية' : '', leave_uploaded: i === 1 })));
    expect(rows[0]?.attendance.absent).toBe(1);
    expect(rows[0]?.attendance.leave).toBe(2);
    expect(rows[0]?.absences).toHaveLength(3);
  });
});