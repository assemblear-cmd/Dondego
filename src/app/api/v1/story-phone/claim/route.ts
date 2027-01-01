import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ApiError, errorHandler } from '@/lib/api-error';
import { claimStoryDraft, countStoryDrafts, isStoryPhone } from '@/lib/instagram/story-phone';

// Where the phone that publishes stories asks for work. `take: false` only asks
// how much there is: the phone may be locked, or its owner in the middle of
// something, and a draft that is taken has to be worked on at once.
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ take: z.boolean() });

export async function POST(req: NextRequest) {
  try {
    if (!(await isStoryPhone(req.headers.get('authorization')))) {
      throw new ApiError(401, 'This phone is not connected.');
    }
    const { take } = bodySchema.parse(await req.json().catch(() => null));
    if (!take) return NextResponse.json({ waiting: await countStoryDrafts() });
    return NextResponse.json({ draft: await claimStoryDraft() });
  } catch (error) {
    return errorHandler(error);
  }
}
