import { describe, expect, it } from 'vitest';
import { temporaryPeople, validateTemporaryAssignment } from './temporary-assignments';
describe('temporary assignments', () => {
  it('includes teachers, administrative staff and accounts without a directory record', () => {
    const people = temporaryPeople([{ id: 't', full_name: 'معلم', national_id: '123', user_id: 'u1' }], [{ id: 's', full_name: 'إداري', national_id: '456', user_id: null, position: 'مساعد إداري' }], [{ user_id: 'u1', name: 'معلم', kind: 'معلم' }, { user_id: 'u2', name: 'حساب آخر', kind: 'مدير' }]);
    expect(people).toHaveLength(3);
    expect(people.find(p => p.key === 'user:u1')).toMatchObject({ nationalId: '123', jobTitle: 'معلم' });
    expect(people.find(p => p.key === 'nid:456')?.jobTitle).toBe('مساعد إداري');
    expect(people.find(p => p.key === 'user:u2')?.name).toBe('حساب آخر');
  });
  it('retains the manually entered duration without computing days', () => {
    expect(validateTemporaryAssignment({ person_key: 't', start_date: '2026-11-16', end_date: '2026-11-19', duration: 'حتى انتهاء المهمة', body: 'النص اليدوي' })).toBe('');
  });
  it('rejects an end date before the start date', () => {
    expect(validateTemporaryAssignment({ person_key: 't', start_date: '2026-11-19', end_date: '2026-11-16', duration: 'أسبوع', body: 'نص' })).toBe('تاريخ نهاية التكليف لا يمكن أن يسبق بدايته.');
  });
});