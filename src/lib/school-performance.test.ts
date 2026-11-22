import { describe, expect, it } from 'vitest';
import { eligibleSchoolModel, SCHOOL_MODELS, schoolWeightedScore } from './school-performance';
describe('official school performance models', () => {
  it.each(Object.entries(SCHOOL_MODELS))('%s weights total 100 without normalizing', (_, model) => {
    expect(model.elements.reduce((s, e) => s + e.weight, 0)).toBe(100);
    expect(new Set(model.elements.map(e => e.id)).size).toBe(model.elements.length);
  });
  it('uses the deputy model rather than teacher elements', () => {
    expect(SCHOOL_MODELS.deputy.elements).toHaveLength(19);
    expect(SCHOOL_MODELS.deputy.elements.find(e => e.name === 'يدعم ويشارك في المبادرات النوعية')?.weight).toBe(10);
    expect(SCHOOL_MODELS.principal.elements.find(e => e.name === 'يسهم في تحسين مستوى أداء المدرسة')?.weight).toBe(10);
  });
  it('does not assume full-time activity leaders are assigned teachers', () => {
    const p = { person_key: 'staff:a', user_id: null, full_name: 'أ', job_title: 'رائد النشاط', is_teacher: false };
    expect(eligibleSchoolModel(p, 'teacher_activity')).toBe(false);
    expect(eligibleSchoolModel({ ...p, is_teacher: true }, 'teacher_activity')).toBe(true);
  });
  it('calculates only complete scores, preserving missing values', () => {
    const elements = SCHOOL_MODELS.counselor.elements;
    expect(schoolWeightedScore(elements, {})).toBeNull();
    expect(schoolWeightedScore(elements, Object.fromEntries(elements.map(e => [e.id, 4])))).toBe(4);
    expect(schoolWeightedScore(elements, Object.fromEntries(elements.map(e => [e.id, 6])))).toBeNull();
  });
  it('matches counselor and deputy jobs independently', () => {
    const p = { person_key: 'staff:a', user_id: null, full_name: 'أ', job_title: 'موجه طلابي', is_teacher: false };
    expect(eligibleSchoolModel(p, 'counselor')).toBe(true);
    expect(eligibleSchoolModel(p, 'deputy')).toBe(false);
    expect(eligibleSchoolModel({ ...p, job_title: 'وكيل الشؤون المدرسية' }, 'deputy')).toBe(true);
  });
});