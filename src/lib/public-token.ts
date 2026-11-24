/** Invalid public links are a normal empty state, not a loader crash. */
export async function readPublicToken<T>(token: string, read: () => Promise<T>, unavailableMessage: string): Promise<T | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  try { return await read(); }
  catch (error) {
    if (error instanceof Error && error.message === unavailableMessage) return null;
    throw error;
  }
}