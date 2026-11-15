import { describe, expect, it } from 'vitest';
import { boxSchema, receptionState, processedCount, submissionSchema, TEMPLATES } from './school-participation';
describe('school participation rules', () => {
  const input = { title: 'صندوق المدرسة', description: '', audience: 'الجميع', kind: 'فكرة', custom_kind: '', starts_at: '2026-11-14T08:00:00.000Z', ends_at: '2026-11-14T09:00:00.000Z', is_open: true, name_mode: 'optional', school_name: 'المدرسة', school_logo: '' };
  it('does not accept entries outside the reception window or while closed', () => {
    expect(receptionState(input, Date.parse('2026-11-14T07:59:00Z'))).toBe('لم يبدأ');
    expect(receptionState(input, Date.parse(input.starts_at))).toBe('مفتوح');
    expect(receptionState(input, Date.parse(input.ends_at))).toBe('منتهي');
    expect(receptionState({ ...input, is_open: false }, Date.parse(input.starts_at))).toBe('مغلق');
  });
  it('rejects reversed dates', () => { expect(boxSchema.safeParse({ ...input, ends_at: input.starts_at }).success).toBe(false); });
  it('accepts saved dates with offsets and compares their actual instants', () => {
    expect(boxSchema.safeParse({ ...input, starts_at: '2026-11-14T08:00:00+00:00', ends_at: '2026-11-14T09:00:00+00:00' }).success).toBe(true);
    expect(boxSchema.safeParse({ ...input, starts_at: '2026-11-14T08:00:00Z', ends_at: '2026-11-14T10:00:00+03:00' }).success).toBe(false);
  });
  it('requires a label for a custom kind', () => { expect(boxSchema.safeParse({ ...input, kind: 'نوع مخصص' }).success).toBe(false); });
  it('permits optional anonymous submission but rejects empty content', () => {
    const submission = { token: 'a'.repeat(64), submissionId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', name: '', body: 'مقترح تطوير', website: '' };
    expect(submissionSchema.safeParse(submission).success).toBe(true);
    expect(submissionSchema.safeParse({ ...submission, body: ' ' }).success).toBe(false);
  });
  it('counts handled cases without counting new or under study', () => { expect(processedCount([{ status: 'جديدة' }, { status: 'قيد الدراسة' }, { status: 'تم اعتمادها' }, { status: 'تم التنفيذ' }, { status: 'غير مناسبة' }])).toBe(3); });
  it('includes sixteen editable suggested templates', () => { expect(TEMPLATES).toHaveLength(16); });
});