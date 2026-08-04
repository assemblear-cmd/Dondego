import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { EVENT_COVER_UPLOAD_PREFIX } from '@/lib/cover-image';
import { consumeRateLimit, tooManyRequests } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const UPLOAD_DIR = path.join(process.cwd(), 'public', 'uploads', 'events');
const MIME_EXTENSIONS: Record<string, string> = {
  'image/gif': '.gif',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  // Any logged-in user can upload a cover for an event they are creating.

  // Each accepted upload writes up to 5 MB to disk — cap the rate per user.
  const limit = consumeRateLimit('upload_user', user.id);
  if (!limit.ok) return tooManyRequests(limit);

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid upload request.' }, { status: 400 });
  }

  const upload = formData.get('file');
  if (!upload || typeof upload === 'string') {
    return NextResponse.json({ error: 'Choose an image file to upload.' }, { status: 400 });
  }

  const file = upload;
  const extension = MIME_EXTENSIONS[file.type];
  if (!extension) {
    return NextResponse.json({ error: 'Upload a JPG, PNG, WebP, or GIF image.' }, { status: 400 });
  }
  if (file.size <= 0) {
    return NextResponse.json({ error: 'The selected image is empty.' }, { status: 400 });
  }
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ error: 'Poster image must be 5 MB or smaller.' }, { status: 400 });
  }

  const filename = `${Date.now()}-${randomUUID()}${extension}`;

  // Vercel runs this on a read-only filesystem, and `public/` is served from
  // the build output — a poster written to disk there fails outright, and on a
  // runtime that allowed the write it would 404 and vanish with the instance.
  // So when a Blob store is configured the file goes there; the disk path stays
  // for local development, where there is no token and the dev server does
  // serve `public/` from disk.
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const { put } = await import('@vercel/blob');
      const blob = await put(`events/${filename}`, file, {
        access: 'public',
        contentType: file.type,
      });
      return NextResponse.json({ url: blob.url }, { status: 201 });
    } catch (error) {
      // A failed upload must not look like a saved poster: say so, and name the
      // way out that always works.
      console.error('Blob upload failed:', error);
      return NextResponse.json(
        { error: 'Could not store the poster image. Try again, or paste an image URL instead.' },
        { status: 502 }
      );
    }
  }

  // No Blob store configured. On a local dev server this writes a poster the
  // server will happily serve; anywhere else it is a misconfiguration —
  // Vercel's filesystem is read-only, so the write throws EROFS. Catch it and
  // answer like the Blob path does, because an unhandled throw here reaches the
  // organizer as a bare 500 with nothing to do about it.
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    await mkdir(UPLOAD_DIR, { recursive: true });
    await writeFile(path.join(UPLOAD_DIR, filename), bytes);
  } catch (error) {
    console.error(
      'Poster write to disk failed. Set BLOB_READ_WRITE_TOKEN to store posters in Vercel Blob:',
      error
    );
    return NextResponse.json(
      { error: 'Could not store the poster image. Try again, or paste an image URL instead.' },
      { status: 502 }
    );
  }

  return NextResponse.json({ url: `${EVENT_COVER_UPLOAD_PREFIX}${filename}` }, { status: 201 });
}
