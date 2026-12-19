// The cookie a signed-in reader's session travels in. Kept out of auth.ts so
// the middleware can ask whether a request carries one without importing the
// rest of that module: it hashes passwords, and bcrypt reaches for Node APIs
// the Edge Runtime does not have.
export const COOKIE_NAME = 'afisha_token';
