/**
 * Substitutes `{name}` placeholders in a dictionary string. Translators keep
 * one sentence per string with the variables inline, so word order can differ
 * between languages instead of being fixed by string concatenation in JSX.
 * An unknown placeholder is left as-is, which shows up in review rather than
 * silently swallowing the value.
 */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match
  );
}
