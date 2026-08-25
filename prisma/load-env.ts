// Local runs keep their credentials in .env, like the rest of the project.
// Nothing loads that file for a plain `tsx` script, though — Prisma reads it
// for its own connection string and leaves the rest of it alone — so a script
// that needs anything else out of .env has to load it itself.

/**
 * Loads `.env` into the environment if there is one. Variables already set win,
 * which is what a scheduled run relies on: CI passes its secrets directly and
 * must never be shadowed by a stray file in the checkout.
 */
export function loadDotEnv(): void {
  try {
    const preset = { ...process.env };
    process.loadEnvFile();
    for (const [key, value] of Object.entries(preset)) {
      if (value !== undefined) process.env[key] = value;
    }
  } catch {
    // No .env is the normal case on a runner.
  }
}
