// The one key this app signs its own artefacts with: session JWTs
// (src/lib/auth.ts) and the checkout-result links a guest buyer is redirected
// back to (src/lib/payments/order-access.ts).
//
// Resolved lazily (not at module load) so a missing secret fails a request
// rather than the build. In production a strong AUTH_SECRET is mandatory — we
// never sign or verify with a guessable fallback, which would let anyone forge
// an admin session or a link into someone else's order. Local dev/tests may run
// without it.
const MIN_SECRET_LENGTH = 16;

export function authSecret(): Uint8Array {
  const configured = process.env.AUTH_SECRET;
  if (configured && configured.length >= MIN_SECRET_LENGTH) {
    return new TextEncoder().encode(configured);
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'AUTH_SECRET is missing or too short. Set a strong random value (>= 16 chars) in production.'
    );
  }
  return new TextEncoder().encode(configured || 'dev-only-insecure-secret');
}
