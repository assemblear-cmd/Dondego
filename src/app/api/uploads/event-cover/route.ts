import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { consumeRateLimit, tooManyRequests } from '@/lib/rate-limit';
import { isBlobConfigured, storeEventCover } from '@/lib/storage/event-cover';
import { processPoster } from '@/lib/storage/poster-image';

export const runtime = 'nodejs';
// Decoding and re-encoding a 5 MB image takes longer than the default budget
// on a cold function.
export const maxDuration = 30;

const MAX_FILE_BYTES = 5 * 1024 * 1024;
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

  // Each accepted upload decodes and stores up to 5 MB — cap the rate per user.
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

  // Shrink before storing: what lands here is what every visitor downloads.
  const poster = await processPoster(
    Buffer.from(await file.arrayBuffer()),
    extension,
    file.type
  );

  try {
    const url = await storeEventCover(poster.body, poster.extension, poster.contentType);
    return NextResponse.json({ url }, { status: 201 });
  } catch (error) {
    // A failed upload must not look like a saved poster: say so, and name the
    // way out that always works. Without a Blob store this is also the
    // read-only filesystem of a deployment rejecting the write, so the log
    // names the variable that fixes it.
    console.error(
      isBlobConfigured()
        ? 'Blob upload failed:'
        : 'Poster write to disk failed. Set BLOB_READ_WRITE_TOKEN to store posters in Vercel Blob:',
      error
    );
    return NextResponse.json(
      { error: 'Could not store the poster image. Try again, or paste an image URL instead.' },
      { status: 502 }
    );
  }
}
