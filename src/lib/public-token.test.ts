import { describe, expect, it, vi } from 'vitest';
import { readPublicToken } from './public-token';

describe('public link reads', () => {
  it('does not call a reader for the crashing malformed link', async () => {
    const read = vi.fn(async () => ({ school: 'مدرسة', year: '1448' }));
    expect(await readPublicToken('invalid-identity-check', read, 'مغلق')).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
  it('preserves available link data', async () => {
    expect(await readPublicToken('a'.repeat(64), async () => ({ year: '1448' }), 'مغلق')).toEqual({ year: '1448' });
  });
  it('treats a closed link as unavailable', async () => {
    expect(await readPublicToken('a'.repeat(64), async () => { throw new Error('مغلق'); }, 'مغلق')).toBeNull();
  });
  it('does not hide an unexpected service failure', async () => {
    await expect(readPublicToken('a'.repeat(64), async () => { throw new Error('network failure'); }, 'مغلق')).rejects.toThrow('network failure');
  });
});