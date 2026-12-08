export type StampChoice = 'with-stamp' | 'without-stamp' | 'cancel';
export type SealOptions = { stamp: boolean; signature: boolean };

/** Each document action gets a new decision; no choice is stored for the next print. */
export function stampDecision(choice: StampChoice): boolean | null {
  if (choice === 'cancel') return null;
  return choice === 'with-stamp';
}

/** Combined stamp/signature decision: cancel stops printing; the signature is only attachable when one is saved. */
export function sealDecision(choice: SealOptions | 'cancel', signatureAvailable: boolean): SealOptions | null {
  if (choice === 'cancel') return null;
  return { stamp: choice.stamp, signature: choice.signature && signatureAvailable };
}
