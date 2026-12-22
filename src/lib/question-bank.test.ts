import { describe, it, expect } from 'vitest';
import { addFromBank, bankExportRows, bankToQuestion, filterBank, outcomeCoverage, type BankQuestion } from './question-bank';
import { draftPayload, type TestDraft } from './diagnostic-tests';

const q = (over: Partial<BankQuestion> = {}): BankQuestion => ({ id: 'b1', root_id: 'b1', version: 1, list_id: 'L', grade: 5, text: 'صنّف المواد', marks: 2, qtype: 'choice', owner_id: 'u', owner_name: 'خالد', academic_year: 1447, lessons: ['m5'], outcomes: [{ id: 'o1', prior: false }], ...over });
const draft = (over: Partial<TestDraft> = {}): TestDraft => ({ id: null, version: 0, year: 1448, title: 'ت', kind: 'judgment', occasion: '', listId: 'L', grade: 5, sections: ['1'], lessonIds: ['e5'], includePrior: false, questions: [], ...over });

describe('بنك الأسئلة', () => {
  it('البحث حسب الدرس أو الناتج أو النص', () => {
    const rows = [q(), q({ id: 'b2', text: 'اشرح الطاقة', lessons: ['e5'], outcomes: [{ id: 'o2', prior: false }] })];
    expect(filterBank(rows, { lessonId: 'e5' }).map((r) => r.id)).toEqual(['b2']);
    expect(filterBank(rows, { outcomeId: 'o1' }).map((r) => r.id)).toEqual(['b1']);
    expect(filterBank(rows, { text: 'صنف' }).map((r) => r.id)).toEqual(['b1']);
    expect(filterBank(rows, {}).length).toBe(2);
  });
  it('السؤال المأخوذ من البنك ينتقل معه ربطه ودرسه ونسخته', () => {
    const d = addFromBank(draft(), q(), 'x', new Set(['m5', 'e5']));
    expect(d.lessonIds).toEqual(['e5', 'm5']);
    expect(d.questions).toEqual([{ uid: 'x', text: 'صنّف المواد', marks: '2', qtype: 'choice', bankId: 'b1', outcomes: ['o1:c'] }]);
    expect(draftPayload(d).questions).toEqual([{ text: 'صنّف المواد', marks: '2', qtype: 'choice', bank_id: 'b1', outcomes: [{ id: 'o1', prior: false }] }]);
    expect(draftPayload(d).academic_year).toBe(1448);
  });
  it('لا يُضاف سؤال من مادة أو صف آخر، ولا درس موقوف', () => {
    expect(addFromBank(draft(), q({ grade: 4 }), 'x', new Set(['m5']))).toEqual(draft());
    expect(addFromBank(draft(), q({ list_id: 'X' }), 'x', new Set(['m5']))).toEqual(draft());
    expect(addFromBank(draft(), q(), 'x', new Set(['e5'])).lessonIds).toEqual(['e5']);
  });
  it('ربط الصف السابق ينتقل في التشخيصي فقط', () => {
    const prior = q({ outcomes: [{ id: 'o1', prior: true }] });
    expect(bankToQuestion(prior, 'x').outcomes).toEqual(['o1:p']);
    expect(addFromBank(draft({ kind: 'diagnostic' }), prior, 'x', new Set(['m5'])).includePrior).toBe(true);
    expect(addFromBank(draft(), prior, 'x', new Set(['m5'])).includePrior).toBe(false);
  });
  it('عدد الأسئلة لكل ناتج والتنبيه للنواتج بلا أسئلة', () => {
    const c = outcomeCoverage([{ id: 'o1' }, { id: 'o2' }, { id: 'o3' }], new Map([['o1', 3]]));
    expect(c.rows.map((r) => r.count)).toEqual([3, 0, 0]);
    expect(c.missing).toBe(2);
  });
  it('التصدير يحمل المادة والصف والدرس والناتج والنوع والدرجة وصاحب السؤال والعام', () => {
    const [row] = bankExportRows([q()], { subject: 'العلوم', gradeName: (g) => `الصف ${g}`, lesson: () => 'المخاليط', outcome: () => '1' });
    expect(row).toEqual({ 'م': 1, 'السؤال': 'صنّف المواد', 'نوع السؤال': 'اختيار من متعدد', 'الدرجة': 2, 'المادة': 'العلوم', 'الصف': 'الصف 5', 'الدرس': 'المخاليط', 'الناتج': '1', 'صاحب السؤال': 'خالد', 'العام الدراسي': '١٤٤٧هـ', 'النسخة': 1 });
  });
});
