import { NextResponse } from 'next/server';
import { ApiError, errorHandler } from '@/lib/api-error';
import { prisma } from '@/lib/prisma';
import { isAdmin, requireUser } from '@/lib/authz';
import {
  VERIFICATION_DOC_EXTENSIONS,
  resolveVerificationDocument,
} from '@/lib/organizations/documents';

// The only way to read a verification document. Two readers are allowed: the
// organizer who uploaded it, and an admin reviewing the application. Everyone
// else gets a 404 rather than a 403, so the endpoint never confirms that a
// given application exists.

export const runtime = 'nodejs';

export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireUser();

    const request = await prisma.organizationVerificationRequest.findUnique({
      where: { id: params.id },
      select: {
        documentPath: true,
        documentName: true,
        documentType: true,
        organization: { select: { ownerId: true } },
      },
    });

    if (!request || !request.documentPath) throw new ApiError(404, 'Document not found.');
    if (!isAdmin(user) && request.organization.ownerId !== user.id) {
      throw new ApiError(404, 'Document not found.');
    }

    const filename = (request.documentName || 'document').replace(/"/g, '');
    const resolved = await resolveVerificationDocument(request.documentPath, filename);
    if (!resolved) throw new ApiError(404, 'Document not found.');

    if (resolved.kind === 'redirect') {
      // A signed link that expires in a minute. Nothing may keep it: not a
      // cache along the way, and not the referrer header of the next page.
      const response = NextResponse.redirect(resolved.url, 302);
      response.headers.set('Cache-Control', 'private, no-store');
      response.headers.set('Referrer-Policy', 'no-referrer');
      return response;
    }

    // Only content types this app itself accepted are echoed back, and always
    // as an attachment with sniffing off: a document is never rendered as a
    // page inside the site's own origin.
    const contentType = VERIFICATION_DOC_EXTENSIONS[request.documentType ?? '']
      ? (request.documentType as string)
      : 'application/octet-stream';

    return new NextResponse(new Uint8Array(resolved.bytes), {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return errorHandler(error);
  }
}
