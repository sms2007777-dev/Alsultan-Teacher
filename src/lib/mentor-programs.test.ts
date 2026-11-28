import { describe, expect, it } from 'vitest';
import { markMentorProgram, mentorPlans, mentorProgramStats, mergeMentorPrograms, validProgramDate } from './mentor-programs';

describe('متابعة الموجهين', () => {
  it('يفصل خطة الموجه الطلابي وبرامج نور عن الموجه الصحي', () => {
    const rows = [{ id: 'old', category: 'counselor' }, { id: 'student', category: 'counselor', plan_kind: 'noor_programs' }, { id: 'health', category: 'health', plan_kind: 'noor_programs' }];
    expect(mentorPlans(rows, 'counselor', 'plan').map(r => r.id)).toEqual(['old']);
    expect(mentorPlans(rows, 'counselor', 'noor_programs').map(r => r.id)).toEqual(['student']);
    expect(mentorPlans(rows, 'health', 'noor_programs').map(r => r.id)).toEqual(['health']);
  });
  it('يسجل نفذ أو لم ينفذ دون اختلاق تاريخ التنفيذ الفعلي', () => {
    const row = { id: '1', text: 'برنامج التوعية', status: null, due_on: '2026-11-28', done_on: '' };
    expect(markMentorProgram(row, 'done')).toMatchObject({ status: 'done', progress: 100, due_on: '2026-11-28', done_on: '' });
    expect(markMentorProgram(row, 'not')).toMatchObject({ status: 'not', progress: 0 });
  });
  it('إعادة الاستيراد لا تغير التنفيذ المحفوظ وتسمح بتكرار البرنامج في موعد آخر', () => {
    const saved = { id: 'old', text: 'التوعية الصحية', due: 'الأسبوع الأول', status: 'done' as const, done_on: '2026-11-01', note: 'محفوظ' };
    const result = mergeMentorPrograms([saved], [{ text: 'التوعية الصحية', due: 'الأسبوع الأول', status: 'not' }, { text: 'التوعية الصحية', due: 'الأسبوع الثاني', status: null }], () => 'new');
    expect(result).toEqual([saved, { id: 'new', text: 'التوعية الصحية', due: 'الأسبوع الثاني', status: null }]);
  });
  it('يميز غير المرصود والمتأخر ويستثني المنفذ من التأخر', () => {
    const rows = [{ id: 'a', text: 'أ', status: null, due_on: '2026-11-27' }, { id: 'b', text: 'ب', status: 'not' as const, due_on: '2026-11-28' }, { id: 'c', text: 'ج', status: 'done' as const, due_on: '2026-11-20' }];
    expect(mentorProgramStats(rows, '2026-11-28')).toEqual({ total: 3, done: 1, not: 1, pending: 1, overdue: 1 });
  });
  it('يرفض التاريخ غير الحقيقي ويحفظ تاريخ الملف كنص عند عدم وضوحه', () => {
    expect(validProgramDate('2026-02-30')).toBe(false);
    expect(validProgramDate('2026-11-28')).toBe(true);
    expect(mergeMentorPrograms([], [{ text: 'برنامج', due: '١٤٤٨/٣/٥', status: null }], () => 'id')[0]?.due).toBe('١٤٤٨/٣/٥');
  });
});