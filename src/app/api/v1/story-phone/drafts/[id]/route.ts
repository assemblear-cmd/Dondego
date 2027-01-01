import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ApiError, errorHandler } from '@/lib/api-error';
import { isStoryPhone, reportStoryDraft } from '@/lib/instagram/story-phone';

// Where the phone says what became of a story. It reports "sharing" before the
// tap that makes the story public, and a refusal here means it must not tap.
export const dynamic = 'force-dynamic';

const bodySchema = z.discriminatedUnion('result', [
  z.object({ result: z.literal('sharing') }),
  z.object({ result: z.literal('rehearsed') }),
  z.object({
    result: z.literal('failed'),
    error: z.string().min(1).max(500),
    screen: z.string().max(20_000).optional(),
  }),
]);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!(await isStoryPhone(req.headers.get('authorization')))) {
      throw new ApiError(401, 'This phone is not connected.');
    }
    const report = bodySchema.parse(await req.json().catch(() => null));
    const { id } = await params;
    if (!(await reportStoryDraft(id, report))) {
      throw new ApiError(409, 'This story is no longer waiting for the phone.');
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorHandler(error);
  }
}
