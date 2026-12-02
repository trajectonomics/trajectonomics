// A tiny stack of close callbacks for Android's Back button. The newest claim closes
// first, so an on-screen number pad over a record sheet closes the pad and leaves the
// sheet up, the same order the person sees them.

let claims: Array<() => void> = [];

/** Registers a Back close callback; call the returned function to withdraw it. */
export function registerBackClaim(close: () => void): () => void {
  const claim = () => close();
  claims.push(claim);
  return () => {
    const index = claims.indexOf(claim);
    if (index !== -1) claims.splice(index, 1);
  };
}

/**
 * Runs and removes the newest Back claim. Returns false when nothing claims Back, so
 * the caller can fall through to the screen's own Back handling.
 */
export function claimBack(): boolean {
  const claim = claims.pop();
  if (claim === undefined) return false;
  claim();
  return true;
}
