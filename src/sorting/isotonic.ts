/**
 * Gewichtete isotone Regression (Pool Adjacent Violators):
 * die nicht fallende Folge, die `values` im Sinne der gewichteten
 * kleinsten Quadrate am nächsten kommt.
 */
export function isotonic(values: readonly number[], weights: readonly number[]): number[] {
  const blocks: { mean: number; weight: number; count: number }[] = []
  values.forEach((value, i) => {
    blocks.push({ mean: value, weight: weights[i], count: 1 })
    while (blocks.length > 1 && blocks[blocks.length - 2].mean > blocks[blocks.length - 1].mean) {
      const last = blocks.pop()!
      const prev = blocks[blocks.length - 1]
      const weight = prev.weight + last.weight
      prev.mean = (prev.mean * prev.weight + last.mean * last.weight) / weight
      prev.weight = weight
      prev.count += last.count
    }
  })
  return blocks.flatMap((b) => Array<number>(b.count).fill(b.mean))
}
