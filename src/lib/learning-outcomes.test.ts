import { describe, it, expect } from 'vitest';
import { diffOutcomes, draftProblems, mergeExtracted, outcomeKey, type SavedOutcome } from './learning-outcomes';

const saved = (number: string, text: string, domain = 'الأعداد', active = true): SavedOutcome => ({ id: number, number, text, domain, active, sort: 0 });
describe('قائمة نواتج التعلم', () => {
  it('رقم الناتج هوية واحدة بالأرقام العربية واللاتينية والمسافات', () => { expect(outcomeKey('١ - ٢')).toBe('1-2'); expect(outcomeKey(' 1-2 ')).toBe('1-2'); });
  it('الفروق: جديدة ومعدلة ومحذوفة قبل الاعتماد', () => {
    const d = diffOutcomes([saved('1', 'يقرأ الأعداد'), saved('2', 'يجمع عددين'), saved('3', 'يطرح عددين')], [{ number: '١', text: 'يقرأ الأعداد', domain: 'الأعداد' }, { number: '2', text: 'يجمع عددين حتى ٩٩', domain: 'الأعداد' }, { number: '4', text: 'يقارن الكسور', domain: 'الكسور' }]);
    expect(d.added.map((r) => r.number)).toEqual(['4']);
    expect(d.changed.map((c) => [c.before.text, c.after.text])).toEqual([['يجمع عددين', 'يجمع عددين حتى ٩٩']]);
    expect(d.removed.map((r) => r.number)).toEqual(['3']);
    expect(d.unchanged).toBe(1);
  });
  it('تغيّر المجال وحده تعديل، وتغيّر شكل الرقم ليس تعديلًا', () => {
    expect(diffOutcomes([saved('1', 'نص')], [{ number: '1', text: 'نص', domain: 'الهندسة' }]).changed).toHaveLength(1);
    expect(diffOutcomes([saved('1', 'نص')], [{ number: ' ١ ', text: 'نص ', domain: 'الأعداد' }])).toMatchObject({ changed: [], unchanged: 1 });
  });
  it('الموقوف لا يُعد محذوفًا من جديد، وعودته إعادة تفعيل', () => {
    const cur = [saved('1', 'نص', 'م', false)];
    expect(diffOutcomes(cur, []).removed).toEqual([]);
    expect(diffOutcomes(cur, [{ number: '1', text: 'نص', domain: 'م' }]).restored).toHaveLength(1);
  });
  it('الاعتماد ممنوع مع رقم فارغ أو نص فارغ أو رقم مكرر', () => {
    expect(draftProblems([{ number: '1', text: 'نص', domain: '' }])).toEqual([]);
    expect(draftProblems([])).toEqual(['القائمة فارغة']);
    const p = draftProblems([{ number: '', text: 'نص', domain: '' }, { number: '2', text: ' ', domain: '' }, { number: '٣', text: 'أ', domain: '' }, { number: '3', text: 'ب', domain: '' }]);
    expect(p).toContain('الصف 1: رقم الناتج فارغ'); expect(p).toContain('الصف 2: نص الناتج فارغ'); expect(p.some((x) => x.startsWith('أرقام مكررة'))).toBe(true);
  });
  it('دمج الصفحات يورّث المجال ويحذف التكرار الحرفي دون اختلاق', () => {
    const rows = mergeExtracted([[{ number: '1', text: 'يقرأ', domain: 'القراءة' }, { number: '2', text: 'يكتب', domain: '' }], [{ number: '2', text: 'يكتب', domain: '' }, { number: '', text: '  ', domain: 'x' }, { number: '3', text: 'يحسب', domain: 'الحساب' }, { number: '', text: 'بلا رقم', domain: '' }]]);
    expect(rows).toEqual([{ number: '1', text: 'يقرأ', domain: 'القراءة' }, { number: '2', text: 'يكتب', domain: 'القراءة' }, { number: '3', text: 'يحسب', domain: 'الحساب' }, { number: '', text: 'بلا رقم', domain: 'الحساب' }]);
  });
});
