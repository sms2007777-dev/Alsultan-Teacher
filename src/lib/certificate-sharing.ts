import type { CircularPerson } from './circular-recipients';

export type CertificatePerson = { key: string; name: string; teacher_id: string | null; phone: string; kind: string };
type DirectoryPerson = { id: string; full_name: string; user_id: string | null; phone: string | null };

export function certificatePeople(accounts: CircularPerson[], teachers: DirectoryPerson[], staff: DirectoryPerson[]): CertificatePerson[] {
  const linked = new Set(accounts.map(a => a.user_id));
  const people = accounts.map(a => {
    const teacher = teachers.find(t => t.user_id === a.user_id);
    const employee = staff.find(s => s.user_id === a.user_id);
    return { key: `account:${a.user_id}`, name: a.name, teacher_id: teacher?.id ?? null, phone: teacher?.phone || employee?.phone || '', kind: a.kind };
  });
  for (const [kind, rows] of [['teacher', teachers], ['staff', staff]] as const) {
    for (const p of rows) {
      if (p.user_id && linked.has(p.user_id)) continue;
      // A dual-role person with one account is represented by that account once.
      if (p.user_id) linked.add(p.user_id);
      people.push({ key: `${kind}:${p.id}`, name: p.full_name, teacher_id: kind === 'teacher' ? p.id : null, phone: p.phone ?? '', kind: kind === 'teacher' ? 'معلم' : 'إداري' });
    }
  }
  return people.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

export function certificateRecipient(c: { teacher_id: string | null; recipient_name: string }, people: CertificatePerson[]) {
  if (c.teacher_id) return people.find(p => p.teacher_id === c.teacher_id) ?? null;
  const matches = people.filter(p => p.name.trim() === c.recipient_name.trim());
  return matches.length === 1 ? matches[0] ?? null : null;
}