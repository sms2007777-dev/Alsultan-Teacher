import { beforeEach, expect, it, vi } from 'vitest';
const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({ select: () => ({ in: (_col: string, ids: string[]) => ({ order: () => ({ order: () => ({ range: (start: number) => request(ids, start) }) }) }) }) }) } }));
import { loadPlanApprovalKeys } from './pending-remedial-plans.data';
beforeEach(() => request.mockReset());
it('continues after a short capped response and reads all approvals', async () => {
  request.mockImplementation((_ids: string[], offset: number) => Promise.resolve({ data: offset < 3 ? [{ analysis_id: 'a', plan_id: String(offset) }] : [], error: null }));
  expect([...await loadPlanApprovalKeys(['a'])]).toEqual(['a:0', 'a:1', 'a:2']);
  expect(request).toHaveBeenCalledTimes(4);
});
it('chunks large analysis lists without losing approval keys', async () => {
  request.mockImplementation((ids: string[], offset: number) => Promise.resolve({ data: offset === 0 ? ids.map(analysis_id => ({ analysis_id, plan_id: 'p' })) : [], error: null }));
  const ids = Array.from({ length: 205 }, (_, i) => String(i));
  expect((await loadPlanApprovalKeys(ids)).size).toBe(205);
  expect(request).toHaveBeenCalledTimes(6);
});
it('reports failed reads instead of treating approvals as missing', async () => {
  request.mockResolvedValue({ data: null, error: new Error('failed') });
  await expect(loadPlanApprovalKeys(['a'])).rejects.toThrow('failed');
});
