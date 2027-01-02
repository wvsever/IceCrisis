// Preserve all distant cascade boundaries. For a close subject, spend the nearest
// map on the subject and its immediate surroundings instead of empty foreground.
export function closeViewSplits(splits, subjectDistance) {
  const result = [...splits];
  if (result.length < 3 || !Number.isFinite(subjectDistance) || subjectDistance <= 0) return result;
  // Leave room for the subject beyond its centre, and keep it out of the 12% fade.
  const detailEnd = Math.max(12, 1.5 * subjectDistance, result[0] * 2);
  result[1] = Math.min(result[1], detailEnd);
  return result;
}
