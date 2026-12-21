import { describe, it, expect } from 'vitest';
import { depthSummary, diffLessons, journeyProblems, lessonProblems, matchLessons, mergeLessonPages, outcomeJourney, type SavedLesson } from './textbook-lessons';

const lesson = (id: string, grade: number, title: string, unit = 'المادة', active = true, sort = 0): SavedLesson => ({ id, grade, unit, title, sort, active });
const books = [lesson('a4', 4, 'خصائص المادة'), lesson('b4', 4, 'القياس', 'المادة', true, 1), lesson('a5', 5, 'المخاليط والمحاليل'), lesson('a6', 6, 'التغيرات الكيميائية'), lesson('x6', 6, 'الطاقة', 'الطاقة', true, 1)];

describe('دروس الكتب ورحلة الناتج', () => {
  it('ناتج متكرر في الرابع والخامس والسادس رحلة واحدة بعمق كل صف', () => {
    const steps = outcomeJourney(['a6', 'a4', 'a5', 'b4'], [{ grade: 5, depth: 'expand', note: 'يضيف المحاليل' }, { grade: 4, depth: 'intro', note: '' }, { grade: 6, depth: 'deepen', note: 'يضيف التفاعل' }], books);
    expect(steps.map((s) => [s.grade, s.depth, s.lessons.map((l) => l.id)])).toEqual([[4, 'intro', ['a4', 'b4']], [5, 'expand', ['a5']], [6, 'deepen', ['a6']]]);
    expect(steps[1]?.note).toBe('يضيف المحاليل');
    expect(journeyProblems(steps)).toEqual([]);
    expect(depthSummary([{ grade: 6, depth: 'deepen' }, { grade: 4, depth: 'intro' }, { grade: 5, depth: 'expand' }]).map((d) => d.text)).toEqual(['الصف الرابع: تمهيدي', 'الصف الخامس: توسّع', 'الصف السادس: تعمّق']);
  });
  it('ناتج مرتبط بدرس في الرابع فقط له خطوة واحدة', () => {
    expect(outcomeJourney(['a4'], [{ grade: 4, depth: 'intro', note: '' }], books).map((s) => s.grade)).toEqual([4]);
  });
  it('الصف المرتبط دون مستوى عمق يمنع الحفظ', () => {
    expect(journeyProblems(outcomeJourney(['a4', 'a5'], [{ grade: 4, depth: 'intro', note: '' }], books))).toEqual(['حدد مستوى العمق في الصف الخامس']);
  });
  it('صفحات الفهرس: الوحدة تُورث والمكرر يُحفظ مرة', () => {
    expect(mergeLessonPages([[{ unit: 'الوحدة الأولى', title: 'الخلايا' }, { unit: '', title: 'التصنيف' }], [{ unit: '', title: ' التصنيف ' }, { unit: 'الوحدة الثانية', title: 'التصنيف' }, { unit: '', title: '' }]])).toEqual([{ unit: 'الوحدة الأولى', title: 'الخلايا' }, { unit: 'الوحدة الأولى', title: 'التصنيف' }, { unit: 'الوحدة الثانية', title: 'التصنيف' }]);
  });
  it('إعادة الرفع تبقي هوية الدرس المطابق وتعرض الجديد والمحذوف والمعاد', () => {
    const current = [lesson('a', 4, 'خصائص المادة'), lesson('b', 4, 'القياس'), lesson('c', 4, 'الصخور', 'الأرض', false)];
    const rows = [{ unit: 'المادة', title: 'خصائص  المادة' }, { unit: 'الأرض', title: 'الصخور' }, { unit: 'الأرض', title: 'التربة' }];
    expect(matchLessons(current, rows).map((r) => r.id)).toEqual(['a', 'c', undefined]);
    const d = diffLessons(current, rows);
    expect([d.added.map((r) => r.title), d.removed.map((r) => r.id), d.restored.map((r) => r.title), d.unchanged]).toEqual([['التربة'], ['b'], ['الصخور'], 1]);
  });
  it('تعديل عنوان درس محفوظ إعادة تسمية لا حذف وإضافة', () => {
    const d = diffLessons([lesson('a', 4, 'القياس')], [{ id: 'a', unit: 'المادة', title: 'القياس والكتلة' }]);
    expect([d.renamed.length, d.added.length, d.removed.length]).toEqual([1, 0, 0]);
  });
  it('العنوان الفارغ والمكرر في الوحدة يمنعان الحفظ', () => {
    expect(lessonProblems([{ unit: 'و', title: 'درس' }, { unit: 'و', title: ' درس' }, { unit: 'و', title: '' }])).toEqual(['الدرس «درس» مكرر في الوحدة نفسها', 'الصف 3: عنوان الدرس فارغ']);
    expect(lessonProblems([{ unit: 'و', title: 'درس' }, { unit: 'ز', title: 'درس' }])).toEqual([]);
  });
});
