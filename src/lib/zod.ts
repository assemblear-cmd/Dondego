import { z } from 'zod';

// The app's single entry point to zod. Every schema module imports `z` from
// here, so the configuration below is in place before any schema is parsed.
//
// Routes hand the first issue's message straight to the browser and the
// mobile app (`error.issues[0]?.message`), so the default wording is part of
// the API. zod 4 reworded every default ("Too small: expected string to have
// >=2 characters"); this error map keeps the wording clients have always
// received. A message written into a schema still wins over it.

/** The type name zod 3 reported for a value ("received …"). */
function receivedType(input: unknown): string {
  if (input === undefined) return 'undefined';
  if (input === null) return 'null';
  if (Array.isArray(input)) return 'array';
  if (typeof input === 'number') return Number.isNaN(input) ? 'nan' : 'number';
  if (input instanceof Date) return 'date';
  if (input instanceof Map) return 'map';
  if (input instanceof Set) return 'set';
  if (typeof input === 'object') {
    return typeof (input as { then?: unknown }).then === 'function' ? 'promise' : 'object';
  }
  return typeof input;
}

function quoted(values: readonly unknown[]): string {
  return values.map((value) => (typeof value === 'string' ? `'${value}'` : String(value))).join(' | ');
}

const FORMAT_MESSAGES: Record<string, string> = {
  email: 'Invalid email',
  url: 'Invalid url',
  uuid: 'Invalid uuid',
  cuid: 'Invalid cuid',
  datetime: 'Invalid datetime',
  date: 'Invalid date',
  regex: 'Invalid',
};

/** zod 3's default message for an issue, or undefined to keep zod 4's. */
export function zod3Message(issue: z.core.$ZodRawIssue): string | undefined {
  switch (issue.code) {
    case 'invalid_type': {
      if (issue.input === undefined) return 'Required';
      if (issue.expected === 'int') return 'Expected integer, received float';
      return `Expected ${issue.expected}, received ${receivedType(issue.input)}`;
    }
    case 'too_small': {
      const { origin, minimum, inclusive } = issue;
      const exact = 'exact' in issue && issue.exact === true;
      if (origin === 'string') {
        return `String must contain ${exact ? 'exactly' : inclusive ? 'at least' : 'over'} ${minimum} character(s)`;
      }
      if (origin === 'array') {
        return `Array must contain ${exact ? 'exactly' : inclusive ? 'at least' : 'more than'} ${minimum} element(s)`;
      }
      if (origin === 'number' || origin === 'int') {
        return `Number must be ${exact ? 'exactly equal to ' : inclusive ? 'greater than or equal to ' : 'greater than '}${minimum}`;
      }
      return undefined;
    }
    case 'too_big': {
      const { origin, maximum, inclusive } = issue;
      const exact = 'exact' in issue && issue.exact === true;
      if (origin === 'string') {
        return `String must contain ${exact ? 'exactly' : inclusive ? 'at most' : 'under'} ${maximum} character(s)`;
      }
      if (origin === 'array') {
        return `Array must contain ${exact ? 'exactly' : inclusive ? 'at most' : 'less than'} ${maximum} element(s)`;
      }
      if (origin === 'number' || origin === 'int') {
        return `Number must be ${exact ? 'exactly' : inclusive ? 'less than or equal to' : 'less than'} ${maximum}`;
      }
      return undefined;
    }
    case 'invalid_format': {
      if (issue.format === 'includes' && 'includes' in issue) {
        return `Invalid input: must include "${String(issue.includes)}"`;
      }
      return FORMAT_MESSAGES[issue.format];
    }
    case 'invalid_value': {
      // zod 3 told a missing value, a value of the wrong type and a string
      // outside the list apart; zod 4 reports all three as invalid_value.
      const def = issue.inst?._zod.def;
      if (def && 'type' in def && def.type === 'literal') {
        return `Invalid literal value, expected ${JSON.stringify(issue.values[0])}`;
      }
      if (issue.input === undefined) return 'Required';
      if (typeof issue.input !== 'string') {
        return `Expected ${quoted(issue.values)}, received ${receivedType(issue.input)}`;
      }
      return `Invalid enum value. Expected ${quoted(issue.values)}, received '${issue.input}'`;
    }
    case 'not_multiple_of':
      return `Number must be a multiple of ${String(issue.divisor)}`;
    case 'unrecognized_keys':
      return `Unrecognized key(s) in object: ${issue.keys.map((key) => `'${key}'`).join(', ')}`;
    case 'invalid_union':
    case 'custom':
      return 'Invalid input';
    default:
      return undefined;
  }
}

z.config({ customError: zod3Message });

export { z };
