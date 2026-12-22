import { describe, it, expect } from 'vitest';
import { acceptHigh, autoLink, readSuggestions, draftPayload, linkKey, marksCents, outcomeShares, pruneQuestions, scopeOptions, testProblems, totalCents, visibleOutcomes, type CatalogOutcome, type TestDraft } from './diagnostic-tests';
import type { SavedLesson } from './textbook-lessons';

const lesson = (id: string, grade: number, title: string): SavedLesson => ({ id, grade, unit: '', title, sort: 0, active: true });
const lessons = [lesson('m5', 5, 'المخاليط'), lesson('e5', 5, 'الطاقة'), lesson('m4', 4, 'خصائص المادة')];
const outcomes: CatalogOutcome[] = [
  { id: 'o1', number: '1', text: 'يصنف المواد', grades: [{ grade: 4, depth: 'intro' }, { grade: 5, depth: 'expand' }] },
  { id: 'o2', number: '2', text: 'يشرح الطاقة', grades: [{ grade: 5, depth: 'intro' }] },
];
const links = [{ lesson_id: 'm5', outcome_id: 'o1' }, { lesson_id: 'm4', outcome_id: 'o1' }, { lesson_id: 'e5', outcome_id: 'o2' }];
const base = { grade: 5, lessons, links, outcomes };
const draft = (over: Partial<TestDraft> = {}): TestDraft => ({ id: null, version: 0, year: 1448, title: 'تشخيصي العلوم', kind: 'diagnostic', occasion: 'term_start', listId: 'L', grade: 5, sections: ['1'], lessonIds: ['m5'], includePrior: false, questions: [{ uid: 'a', text: 'س', marks: '4', outcomes: [linkKey('o1', false)], qtype: '', bankId: null }], ...over });

describe('إنشاء الاختبار التشخيصي', () => {
  it('تظهر نواتج الدروس المختارة فقط بمستوى عمقها في صف الاختبار', () => {
    const v = visibleOutcomes({ ...base, kind: 'judgment', includePrior: true, lessonIds: ['m5'] });
    expect(v.map((x) => [x.key, x.depth, x.lessons])).toEqual([['o1:c', 'expand', ['المخاليط']]]);
  });
  it('في التشخيصي يظهر ناتج الصف السابق للناتج الذي دُرس فيه فقط', () => {
    const v = visibleOutcomes({ ...base, kind: 'diagnostic', includePrior: true, lessonIds: ['m5', 'e5'] });
    expect(v.map((x) => [x.key, x.grade, x.depth])).toEqual([['o1:c', 5, 'expand'], ['o1:p', 4, 'intro'], ['o2:c', 5, 'intro']]);
  });
  it('درجة السؤال تُوزع على نواتجه بالتساوي ومجموع الأنصبة يساوي مجموع الدرجات', () => {
    const qs = [{ marks: '4', outcomes: ['a', 'b'], qtype: '', bankId: null }, { marks: '5', outcomes: ['a', 'b', 'c'], qtype: '', bankId: null }, { marks: '٢٫٥', outcomes: ['c', 'c'], qtype: '', bankId: null }];
    const s = outcomeShares(qs);
    expect([s.get('a'), s.get('b'), s.get('c')]).toEqual([367, 367, 416]);
    expect([...s.values()].reduce((x, y) => x + y, 0)).toBe(totalCents(qs));
  });
  it('الدرجة غير الصحيحة تُرفض', () => {
    expect([marksCents('0'), marksCents('-1'), marksCents('1.234'), marksCents('أ'), marksCents('2.5')]).toEqual([null, null, null, null, 250]);
  });
  it('لا يُعتمد اختبار فيه سؤال غير مربوط بناتج، ويُحفظ مسودة', () => {
    const v = visibleOutcomes({ ...base, kind: 'diagnostic', includePrior: false, lessonIds: ['m5'] });
    const d = draft({ questions: [{ uid: 'a', text: 'س', marks: '4', outcomes: [], qtype: '', bankId: null }] });
    expect(testProblems(d, v, false)).toEqual([]);
    expect(testProblems(d, v, true)).toEqual(['السؤال ١ غير مربوط بناتج']);
    expect(testProblems(draft(), v, true)).toEqual([]);
  });
  it('إلغاء درس يزيل روابط نواتجه من الأسئلة', () => {
    const v = visibleOutcomes({ ...base, kind: 'diagnostic', includePrior: false, lessonIds: ['e5'] });
    const q = pruneQuestions(draft().questions, v);
    expect(q[0]?.outcomes).toEqual([]);
    expect(testProblems(draft({ lessonIds: ['e5'] }), v, false)).toEqual(['السؤال ١ مربوط بناتج غير ظاهر']);
  });
  it('المعلم يختار من مواده وفصوله فقط', () => {
    const ctx = { manage_all: false, user_id: 'u', classes: [], scopes: [{ list_id: 'L', grade: 5, sections: ['2'] }] };
    const o = scopeOptions(ctx, [{ id: 'L' }, { id: 'X' }]);
    expect([o.listIds, o.grades('L'), o.sections('L', 5), o.sections('X', 5)]).toEqual([['L'], [5], ['2'], []]);
    const all = scopeOptions({ ...ctx, manage_all: true, classes: [{ grade: 4, sections: ['1', '2'] }] }, [{ id: 'L' }, { id: 'X' }]);
    expect([all.listIds, all.sections('X', 4)]).toEqual([['L', 'X'], ['1', '2']]);
  });
  it('الحفظ يرسل الروابط دون تكرار', () => {
    const p = draftPayload(draft({ kind: 'judgment', includePrior: true, questions: [{ uid: 'a', text: ' س ', marks: '٤', outcomes: ['o1:c', 'o1:c', 'o1:p'], qtype: '', bankId: null }] }));
    expect(p.occasion).toBe(''); expect(p.include_previous).toBe(false);
    expect(p.questions).toEqual([{ text: 'س', marks: '4', qtype: '', bank_id: '', outcomes: [{ id: 'o1', prior: false }, { id: 'o1', prior: true }] }]);
  });
  it('دروس مرتبطة بناتج واحد تربط السؤال به مباشرة، وأكثر من ناتج لا يُربط تلقائيًا', () => {
    const one = visibleOutcomes({ ...base, kind: 'diagnostic', includePrior: true, lessonIds: ['m5'] });
    const q = [{ uid: 'a', text: 'س', marks: '2', outcomes: [], qtype: '', bankId: null }, { uid: 'b', text: 'س', marks: '2', outcomes: ['o1:p'], qtype: '', bankId: null }];
    expect(autoLink(q, one).map((x) => x.outcomes)).toEqual([['o1:c'], ['o1:p']]);
    const two = visibleOutcomes({ ...base, kind: 'judgment', includePrior: false, lessonIds: ['m5', 'e5'] });
    expect(autoLink(q, two)[0]?.outcomes).toEqual([]);
  });
  it('الاقتراح يُقبل من نواتج دروس الاختبار فقط', () => {
    const v = visibleOutcomes({ ...base, kind: 'judgment', includePrior: false, lessonIds: ['m5'] });
    const got = readSuggestions([{ question: 1, outcome: 'n1', confidence: 'high' }, { question: 2, outcome: 'n2', confidence: 'high' }, { question: 2, outcome: 'o2:c', confidence: 'low' }, { question: 9, outcome: 'n1', confidence: 'low' }, { question: 1, outcome: 'n1', confidence: 'low' }], v, 2);
    expect(got).toEqual([{ index: 0, key: 'o1:c', confidence: 'high' }]);
  });
  it('اعتماد الكل يربط عالية الثقة ويُبقي المنخفضة للمراجعة', () => {
    const q = [{ uid: 'a', text: 'س', marks: '2', outcomes: [], qtype: '', bankId: null }, { uid: 'b', text: 'س', marks: '2', outcomes: [], qtype: '', bankId: null }];
    const r = acceptHigh(q, { a: { key: 'o1:c', confidence: 'high' }, b: { key: 'o2:c', confidence: 'low' } });
    expect(r.questions.map((x) => x.outcomes)).toEqual([['o1:c'], []]);
    expect(r.suggestions).toEqual({ b: { key: 'o2:c', confidence: 'low' } });
  });
});
