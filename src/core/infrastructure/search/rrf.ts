export function rrfFuse(
  keywordIds: number[],
  vectorIds: number[],
  k = 60,
  limit = 40
): { id: number; score: number }[] {
  const scores = new Map<number, number>()
  keywordIds.forEach((id, index) => {
    scores.set(id, (scores.get(id) ?? 0) + 1 / (k + index + 1))
  })
  vectorIds.forEach((id, index) => {
    scores.set(id, (scores.get(id) ?? 0) + 1 / (k + index + 1))
  })
  return [...scores.entries()]
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}
