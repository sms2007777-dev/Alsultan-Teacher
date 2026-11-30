export type StampChoice = 'with-stamp' | 'without-stamp' | 'cancel';

/** Each document action gets a new decision; no choice is stored for the next print. */
export function stampDecision(choice: StampChoice): boolean | null {
  if (choice === 'cancel') return null;
  return choice === 'with-stamp';
}