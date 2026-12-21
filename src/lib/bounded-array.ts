import { z } from 'zod';

/**
 * z.array(item) whose length is checked before any element is looked at.
 *
 * zod's own .max() on an array only marks the result as failed: it still
 * validates every element and keeps an issue for each one that fails. A
 * request body holding a very long array of bad elements therefore costs
 * memory in proportion to its length before the request is refused. Here an
 * array over `max` fails on its length alone, with a single issue, and its
 * elements are never validated. Within the limit it is exactly
 * z.array(item).min(min).max(max), messages included.
 */
export function boundedArray<T extends z.ZodTypeAny>(
  item: T,
  { min, max, minMessage, maxMessage }: {
    min?: number;
    max: number;
    minMessage?: string;
    maxMessage?: string;
  },
) {
  let array = z.array(item).max(max, maxMessage);
  if (min !== undefined) array = array.min(min, minMessage);

  const lengthGate = z.unknown().superRefine((value, ctx) => {
    if (Array.isArray(value) && value.length > max) {
      ctx.addIssue({
        code: z.ZodIssueCode.too_big,
        type: 'array',
        maximum: max,
        inclusive: true,
        exact: false,
        ...(maxMessage ? { message: maxMessage } : {}),
      });
    }
  });

  // A pipeline stops after its first stage fails, so the array schema never
  // runs on an oversized value.
  return lengthGate.pipe(array);
}
