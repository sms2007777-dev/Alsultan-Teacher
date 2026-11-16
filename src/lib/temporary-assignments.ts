export type TemporaryPerson = { key: string; name: string; nationalId: string; jobTitle: string };
type DirectoryRow = { id: string; full_name: string; national_id: string; user_id: string | null; position?: string };
export function temporaryPeople(teachers: DirectoryRow[], staff: DirectoryRow[], accounts: { user_id: string; name: string; kind: string }[]): TemporaryPerson[] {
  const people = new Map<string, TemporaryPerson>();
  for (const [kind, rows] of [['teacher', teachers], ['staff', staff]] as const) {
    for (const row of rows) {
      const key = row.user_id ? `user:${row.user_id}` : row.national_id.trim() ? `nid:${row.national_id.trim()}` : `${kind}:${row.id}`;
      const previous = people.get(key);
      const job = kind === 'teacher' ? 'معلم' : row.position || 'إداري';
      people.set(key, { key, name: previous?.name || row.full_name, nationalId: previous?.nationalId || row.national_id, jobTitle: previous ? [...new Set([previous.jobTitle, job])].join(' · ') : job });
    }
  }
  for (const account of accounts) {
    const key = `user:${account.user_id}`;
    if (!people.has(key)) people.set(key, { key, name: account.name, nationalId: '', jobTitle: account.kind || 'مستخدم' });
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}
export function validateTemporaryAssignment(value: { person_key: string; start_date: string; end_date: string; duration: string; body: string }) {
  if (!value.person_key) return 'اختر المنسوب من القائمة.';
  if (!value.start_date || !value.end_date) return 'حدد تاريخ بداية التكليف ونهايته.';
  if (value.end_date < value.start_date) return 'تاريخ نهاية التكليف لا يمكن أن يسبق بدايته.';
  if (!value.duration.trim()) return 'اكتب مدة التكليف.';
  if (!value.body.trim()) return 'الصق نص التكليف.';
  return '';
}