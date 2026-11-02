import { expect, it } from 'vitest';
import { canAddNafesEvidence, groupNafesEvidence, validNafesGrade, type NafesEntry } from './nafes-evidence';
it('يصنف التقرير في صفه فقط من الأول للسادس', () => {
  const entry: NafesEntry = { id: 'x', user_id: 't', item_no: '3', name: 'تقرير', path: '', mime: '', created_at: '' };
  const groups = groupNafesEvidence([entry]);
  expect(groups.map(g => g.name)).toEqual(['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس']);
  expect(groups.find(g => g.id === '3')?.entries.map(e => e.id)).toEqual(['x']);
  expect(groups.filter(g => g.id !== '3').every(g => g.entries.length === 0)).toBe(true);
});
it('يرفض التصنيف خارج الصفوف المحددة', () => { expect(validNafesGrade('3')).toBe(true); expect(validNafesGrade('7')).toBe(false); expect(validNafesGrade('')).toBe(false); });
it('يسمح بالشاهد العاشر ويرفض الحادي عشر', () => { expect(canAddNafesEvidence(9)).toBe(true); expect(canAddNafesEvidence(10)).toBe(false); });