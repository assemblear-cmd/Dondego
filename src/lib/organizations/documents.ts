import { randomUUID } from 'crypto';
import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';

// Storage for blue-check supporting documents (an ID, a letter of authority).
//
// These are not posters: they are personal papers that only their owner and an
// admin may ever see, so nothing here writes into `public/`. Locally the file
// lands in private-uploads/ (git-ignored, not served by Next) and is streamed
// back through an auth-gated route. On Vercel the filesystem is read-only, so
// the file goes to Blob storage under a random key; Blob has no per-request
// authorization, which means that URL is unguessable rather than truly private —
// the gated route is still the only place it is ever handed out, and it is never
// rendered into a page for anyone but the owner and admins.

export const MAX_VERIFICATION_DOC_BYTES = 8 * 1024 * 1024;

export const VERIFICATION_DOC_EXTENSIONS: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const LOCAL_DOC_DIR = path.join(process.cwd(), 'private-uploads', 'verification');

export type StoredDocument = {
  /** Opaque handle persisted on the request row. */
  path: string;
  name: string;
  type: string;
};

/**
 * Original filename reduced to something safe to echo back into a header or a
 * page. Display only — the stored name is always a fresh UUID.
 */
export function sanitizeDocumentName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'document';
  return base.replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 200) || 'document';
}

export async function storeVerificationDocument(file: File): Promise<StoredDocument> {
  const extension = VERIFICATION_DOC_EXTENSIONS[file.type];
  if (!extension) {
    throw new Error('unsupported-type');
  }

  const filename = `${randomUUID()}${extension}`;
  const displayName = sanitizeDocumentName(file.name || `document${extension}`);

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import('@vercel/blob');
    const blob = await put(`verification/${filename}`, file, {
      access: 'public',
      contentType: file.type,
      // Vercel appends its own random suffix; keeping it makes the key
      // unguessable even to someone who learns the UUID from elsewhere.
      addRandomSuffix: true,
    });
    return { path: `blob:${blob.url}`, name: displayName, type: file.type };
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  await mkdir(LOCAL_DOC_DIR, { recursive: true });
  await writeFile(path.join(LOCAL_DOC_DIR, filename), bytes);
  return { path: `local:${filename}`, name: displayName, type: file.type };
}

export type ResolvedDocument =
  | { kind: 'redirect'; url: string }
  | { kind: 'file'; bytes: Buffer };

/**
 * Turns a stored handle back into something the download route can answer with.
 * Callers must have authorized the reader first — this resolves bytes, it
 * decides nothing about access.
 *
 * `documentPath` is validated on the way in (isVerificationDocumentPath), and
 * the local branch re-checks that the resolved file really sits inside the
 * upload directory, so a handle that somehow slipped past validation still
 * cannot walk out of it.
 */
export async function resolveVerificationDocument(
  documentPath: string
): Promise<ResolvedDocument | null> {
  if (documentPath.startsWith('blob:')) {
    return { kind: 'redirect', url: documentPath.slice('blob:'.length) };
  }

  if (!documentPath.startsWith('local:')) return null;

  const filename = documentPath.slice('local:'.length);
  const resolved = path.resolve(LOCAL_DOC_DIR, filename);
  if (path.dirname(resolved) !== path.resolve(LOCAL_DOC_DIR)) return null;

  try {
    return { kind: 'file', bytes: await readFile(resolved) };
  } catch {
    return null;
  }
}
