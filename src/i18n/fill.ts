/**
 * Fills the {placeholders} in a dictionary string.
 *
 * Dictionary entries keep their variables inline — "{sold}/{capacity} sold" —
 * so a translator sees the whole sentence and can move the pieces around it.
 * An unknown key is left as written rather than blanked, so a typo shows up as
 * "{sold}" on screen instead of silently disappearing.
 */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key) => (key in values ? String(values[key]) : whole));
}
