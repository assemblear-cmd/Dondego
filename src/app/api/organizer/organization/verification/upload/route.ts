import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { errorHandler } from '@/lib/api-error';
import { requireUser } from '@/lib/authz';
import { consumeRateLimit, tooManyRequests } from '@/lib/rate-limit';
import {
  MAX_VERIFICATION_DOC_BYTES,
  VERIFICATION_DOC_EXTENSIONS,
  storeVerificationDocument,
} from '@/lib/organizations/documents';

// Uploads the document that backs a blue-check application. It returns an
// opaque handle; the browser sends that handle back with the application, and
// the file itself is only ever readable through the auth-gated download route.

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();

    // Only someone who already has a page can upload — otherwise the endpoint
    // is free storage for any account that can log in.
    const organization = await prisma.organization.findUnique({
      where: { ownerId: user.id },
      select: { id: true },
    });
    if (!organization) {
      return NextResponse.json({ error: 'Create your organization page first.' }, { status: 404 });
    }

    const limit = await consumeRateLimit('upload_user', user.id);
    if (!limit.ok) return tooManyRequests(limit);

    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return NextResponse.json({ error: 'Invalid upload request.' }, { status: 400 });
    }

    const upload = formData.get('file');
    if (!upload || typeof upload === 'string') {
      return NextResponse.json({ error: 'Choose a document to upload.' }, { status: 400 });
    }

    if (!VERIFICATION_DOC_EXTENSIONS[upload.type]) {
      return NextResponse.json(
        { error: 'Attach a PDF, JPG, PNG, or WebP document.' },
        { status: 400 }
      );
    }
    if (upload.size <= 0) {
      return NextResponse.json({ error: 'The selected file is empty.' }, { status: 400 });
    }
    if (upload.size > MAX_VERIFICATION_DOC_BYTES) {
      return NextResponse.json({ error: 'The document must be 8 MB or smaller.' }, { status: 400 });
    }

    try {
      const stored = await storeVerificationDocument(upload);
      return NextResponse.json(stored, { status: 201 });
    } catch (error) {
      // A failed upload must not look like a saved document — say so plainly,
      // and leave the application submittable without one.
      console.error('Verification document upload failed:', error);
      return NextResponse.json(
        { error: 'Could not store the document. Try again, or submit without it.' },
        { status: 502 }
      );
    }
  } catch (error) {
    return errorHandler(error);
  }
}
