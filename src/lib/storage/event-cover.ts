import { randomUUID } from 'crypto';
import { mkdir, readdir, stat, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { EVENT_COVER_UPLOAD_PREFIX, isEventCoverPath } from '@/lib/cover-image';

// The one place that knows where organizer posters are kept. Uploads and the
// cleanup cron both go through here, so switching provider is a change to this
// file rather than a hunt through routes.
//
// Two backends: Vercel Blob when a store is configured, the local `public/`
// directory otherwise. The disk path only works under `next dev`, where the
// dev server reads `public/` per request — see the upload route for why it is
// not viable in a deployment.

const UPLOAD_DIR = path.join(process.cwd(), 'public', 'uploads', 'events');
const BLOB_HOST_SUFFIX = '.public.blob.vercel-storage.com';
const BLOB_PREFIX = 'events/';

export function isBlobConfigured(): boolean {
  return !!process.env.BLOB_READ_WRITE_TOKEN;
}

/**
 * Whether this URL is a poster *we* stored, and may therefore delete.
 *
 * `Event.coverImage` also holds URLs an organizer pasted into the form — those
 * point at someone else's server, and the cleanup must never try to reach for
 * them. Anything not recognised here is treated as foreign and left alone.
 */
export function isStoredEventCover(value: string | null | undefined): boolean {
  if (!value) return false;
  const url = value.trim();
  if (!url) return false;
  if (isEventCoverPath(url)) return true;

  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith(BLOB_HOST_SUFFIX) &&
      parsed.pathname.startsWith(`/${BLOB_PREFIX}`)
    );
  } catch {
    return false;
  }
}

/**
 * The identity of a stored poster, independent of how its URL is spelled.
 *
 * Sweeping orphans means comparing what the store holds against what the
 * database references, and those two arrive in different shapes — a listing
 * gives a pathname, a row gives whatever `put()` returned. Reducing both to the
 * filename makes the comparison exact. Returns null for anything we did not
 * store, so a pasted URL can never match a file of ours.
 */
export function storedCoverKey(value: string | null | undefined): string | null {
  if (!isStoredEventCover(value)) return null;
  const url = value!.trim();
  const pathname = isEventCoverPath(url) ? url : new URL(url).pathname;
  const key = pathname.slice(pathname.lastIndexOf('/') + 1);
  return key || null;
}

export type StoredCover = {
  /** Filename, matching what `storedCoverKey` derives from a row's URL. */
  key: string;
  /** What to hand back to `deleteStoredCovers`. */
  url: string;
  uploadedAt: Date;
};

/**
 * What the store actually holds, newest first, capped at `limit`.
 *
 * A short listing is safe — the files it misses are simply examined on the
 * next run. The reference set it gets compared against is the side that must
 * never be partial.
 */
export async function listStoredCovers(limit: number): Promise<StoredCover[]> {
  if (limit <= 0) return [];

  if (isBlobConfigured()) {
    const { list } = await import('@vercel/blob');
    const covers: StoredCover[] = [];
    let cursor: string | undefined;

    do {
      const page = await list({ prefix: BLOB_PREFIX, cursor, limit: Math.min(limit, 1000) });
      for (const blob of page.blobs) {
        const key = blob.pathname.slice(blob.pathname.lastIndexOf('/') + 1);
        if (key) covers.push({ key, url: blob.url, uploadedAt: new Date(blob.uploadedAt) });
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor && covers.length < limit);

    return covers.slice(0, limit);
  }

  let filenames: string[];
  try {
    filenames = await readdir(UPLOAD_DIR);
  } catch (error) {
    // Nothing has been uploaded on this machine yet.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }

  const covers: StoredCover[] = [];
  for (const filename of filenames) {
    const url = `${EVENT_COVER_UPLOAD_PREFIX}${filename}`;
    // Reuse the same shape check the delete path uses, so a stray file the
    // upload route could never have written is not treated as ours.
    if (!isEventCoverPath(url)) continue;
    try {
      const stats = await stat(path.join(UPLOAD_DIR, filename));
      covers.push({ key: filename, url, uploadedAt: stats.mtime });
    } catch {
      // Deleted between listing and stat — nothing to collect.
    }
  }

  return covers.slice(0, limit);
}

/** Stores the bytes and returns the public URL the event will point at. */
export async function storeEventCover(
  body: Buffer,
  extension: string,
  contentType: string
): Promise<string> {
  const filename = `${Date.now()}-${randomUUID()}${extension}`;

  if (isBlobConfigured()) {
    const { put } = await import('@vercel/blob');
    const blob = await put(`${BLOB_PREFIX}${filename}`, body, {
      access: 'public',
      contentType,
    });
    return blob.url;
  }

  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, filename), body);
  return `${EVENT_COVER_UPLOAD_PREFIX}${filename}`;
}

/**
 * Deletes posters we stored, skipping anything foreign. A poster that is
 * already gone counts as deleted — the caller's goal is that it no longer
 * exists, and a re-run must not fail on the leftovers of the previous one.
 *
 * Returns the URLs actually removed, not a count: the caller clears
 * `Event.coverImage` for exactly those. A poster whose delete failed keeps its
 * URL on the row, so the next run tries again instead of leaking the file.
 */
export async function deleteStoredCovers(urls: (string | null | undefined)[]): Promise<string[]> {
  const ours = urls.filter((url): url is string => isStoredEventCover(url)).map((url) => url.trim());
  if (ours.length === 0) return [];

  const blobUrls = ours.filter((url) => !isEventCoverPath(url));
  const localPaths = ours.filter((url) => isEventCoverPath(url));
  const deleted: string[] = [];

  if (blobUrls.length > 0) {
    try {
      const { del } = await import('@vercel/blob');
      // del() takes the whole batch in one request, and succeeds or fails as one.
      await del(blobUrls);
      deleted.push(...blobUrls);
    } catch (error) {
      console.error(`Could not delete ${blobUrls.length} poster(s) from Blob storage:`, error);
    }
  }

  for (const localPath of localPaths) {
    const filename = localPath.slice(EVENT_COVER_UPLOAD_PREFIX.length);
    try {
      await unlink(path.join(UPLOAD_DIR, filename));
      deleted.push(localPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        deleted.push(localPath);
        continue;
      }
      console.error(`Could not delete poster ${localPath}:`, error);
    }
  }

  return deleted;
}
