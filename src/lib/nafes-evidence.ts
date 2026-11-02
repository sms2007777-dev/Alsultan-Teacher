export const NAFES_GRADES = [
  { id: '1', name: 'الأول' }, { id: '2', name: 'الثاني' }, { id: '3', name: 'الثالث' },
  { id: '4', name: 'الرابع' }, { id: '5', name: 'الخامس' }, { id: '6', name: 'السادس' },
] as const;
export const validNafesGrade = (grade: string) => NAFES_GRADES.some(g => g.id === grade);
export const canAddNafesEvidence = (count: number) => count < 10;
export type NafesEntry = { id: string; user_id: string; item_no: string; name: string; path: string; mime: string; created_at: string };
export function groupNafesEvidence(entries: NafesEntry[]) {
  return NAFES_GRADES.map(grade => ({ ...grade, entries: entries.filter(e => e.item_no === grade.id) }));
}