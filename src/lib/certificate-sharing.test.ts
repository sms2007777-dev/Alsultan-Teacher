import { describe, expect, it } from 'vitest';
import { certificatePeople, certificateRecipient } from './certificate-sharing';

describe('certificate recipients', () => {
  it('includes every account, including the principal without a directory record', () => {
    const people = certificatePeople([{ user_id: 'principal', name: 'المدير', kind: 'مدير' }, { user_id: 'teacher-user', name: 'المعلم', kind: 'معلم' }], [{ id: 't1', full_name: 'المعلم', user_id: 'teacher-user', phone: '0551234567' }], []);
    expect(people.map(p => p.key).sort()).toEqual(['account:principal', 'account:teacher-user']);
    expect(people.find(p => p.key === 'account:principal')?.teacher_id).toBeNull();
  });
  it('keeps a dual-role account once and never uses staff ids as teacher ids', () => {
    const people = certificatePeople([{ user_id: 'u', name: 'مشترك', kind: 'معلم' }], [{ id: 't', full_name: 'مشترك', user_id: 'u', phone: '0551234567' }], [{ id: 's', full_name: 'مشترك', user_id: 'u', phone: '' }, { id: 's2', full_name: 'إداري', user_id: null, phone: '' }]);
    expect(people).toHaveLength(2);
    expect(people.find(p => p.key === 'staff:s2')?.teacher_id).toBeNull();
    expect(certificateRecipient({ teacher_id: 't', recipient_name: 'اسم قديم' }, people)?.phone).toBe('0551234567');
  });
  it('does not address an ambiguous same-name certificate to the wrong person', () => {
    const people = certificatePeople([{ user_id: 'a', name: 'متشابه', kind: 'مستخدم' }, { user_id: 'b', name: 'متشابه', kind: 'مستخدم' }], [], []);
    expect(certificateRecipient({ teacher_id: null, recipient_name: 'متشابه' }, people)).toBeNull();
  });
});