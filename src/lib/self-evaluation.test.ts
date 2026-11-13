import { describe, expect, it } from 'vitest';
import { buildSelfItems, selfAccountAllowed, selfSummary } from './self-evaluation';
describe('self evaluation rules', () => {
  it('only the owner with the platform capability can evaluate', () => {
    expect(selfAccountAllowed('owner', 'owner', true)).toBe(true);
    expect(selfAccountAllowed('owner', 'other-admin', true)).toBe(false);
    expect(selfAccountAllowed('owner', 'owner', false)).toBe(false);
  });
  it('uses the existing indicators and their evidence requirements without generating criteria', () => {
    const nodes = [{ id: 'd', parent_id: null, level: 'domain', title: 'الإدارة المدرسية', archived: false }, { id: 'i', parent_id: 'd', level: 'indicator', title: 'المؤشر الموجود', archived: false }];
    const items = buildSelfItems(nodes, [{ id: 'r', node_id: 'i', title: 'الشاهد الموجود' }]);
    expect(items).toHaveLength(1); expect(items[0]?.sourceId).toBe('i'); expect(items[0]?.requirementIds).toEqual(['r']); expect(items[0]?.rating).toBeNull();
  });
  it('supports current imported indicator codes stored as domains', () => {
    expect(buildSelfItems([{ id: 'code', parent_id: null, level: 'domain', title: '١-١-١-١', archived: false }], []).map(i => i.title)).toEqual(['١-١-١-١']);
  });
  it('keeps completion separate from ratings and improvement completion', () => {
    const items = buildSelfItems([{ id: 'a', parent_id: null, level: 'domain', title: 'أ', archived: false }, { id: 'b', parent_id: null, level: 'domain', title: 'ب', archived: false }], []);
    const first = items[0]; if (!first) throw new Error('missing source');
    first.rating = 2; first.action = 'متابعة'; first.due = '2026-11-01';
    expect(selfSummary(items, '2026-11-13')).toEqual({ total: 2, rated: 1, completion: 50, average: 2, plans: 1, completed: 0, overdue: 1 });
    first.status = 'completed'; expect(selfSummary(items, '2026-11-13').overdue).toBe(0);
  });
});