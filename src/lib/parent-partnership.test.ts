import { describe, expect, it } from 'vitest';
import { parentPartnershipSchema, parentPartnershipAnalysis, parentNextStep, type ParentResponse } from './parent-partnership';
const input = { name: 'ولي أمر تجريبي', phone: '٠٥٠١٢٣٤٥٦٧', experience: 'خبرة في التقنية', fields: ['التقنية والابتكار'], contribution: 'ورشة تطبيقية', readiness: 'ready', availability: 'مشاركة في فعالية واحدة', format: 'حضوريًا في المدرسة', enablers: ['التنسيق المسبق'], idea: '', consent: true };
describe('parent partnership', () => {
  it('requires every parent name', () => { expect(parentPartnershipSchema.safeParse({ ...input, name: '' }).success).toBe(false); });
  it('requires every parent mobile number', () => { expect(parentPartnershipSchema.safeParse({ ...input, phone: '' }).success).toBe(false); });
  it('accepts and normalizes Arabic mobile digits', () => { expect(parentPartnershipSchema.parse(input).phone).toBe('0501234567'); });
  it('keeps diverse partnership fields', () => { expect(parentPartnershipSchema.parse({ ...input, fields: ['التدريب ونقل الخبرات', 'التطوع وتنظيم الفعاليات', 'الدعم العيني ورعاية البرامج', 'الخدمات والتجهيزات'] }).fields).toHaveLength(4); });
  it('separates current readiness from future interest', () => {
    const base = parentPartnershipSchema.parse(input);
    const rows: ParentResponse[] = ['ready', 'explore', 'later', 'unavailable'].map((r, i) => ({ ...base, readiness: r as ParentResponse['readiness'], id: String(i), created_at: '' }));
    const result = parentPartnershipAnalysis(rows);
    expect(result).toMatchObject({ total: 4, ready: 1, interested: 1, later: 1 });
    expect(result.fields.find(x => x.field === 'التقنية والابتكار')?.count).toBe(2);
    expect(parentNextStep(rows[0] ?? rows[1] as ParentResponse)).toContain('التقنية والابتكار');
  });
  it('does not accept unrecognized choices or missing consent', () => {
    expect(parentPartnershipSchema.safeParse({ ...input, fields: ['unknown'] }).success).toBe(false);
    expect(parentPartnershipSchema.safeParse({ ...input, consent: false }).success).toBe(false);
  });
});