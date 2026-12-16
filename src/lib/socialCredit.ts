// The remilia API used to return socialCredit as { score, components }.
// It now returns a plain number. Accept both so a shape change upstream
// does not silently zero the column again.
export function parseSocialCredit(value: unknown): number {
  const raw =
    typeof value === 'object' && value !== null && 'score' in value
      ? (value as { score: unknown }).score
      : value;
  const score = Number(raw);
  return Number.isFinite(score) ? score : 0;
}
