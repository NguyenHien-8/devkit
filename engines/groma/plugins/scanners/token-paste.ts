/** Fixed tokens around one formal bound possible selected macro names without expanding an argument. */
export function pasteBoundary(
  operands: string[],
  formals: ReadonlySet<string>,
): { prefix: string; suffix: string } | undefined {
  if (!operands.every(word => /^[A-Za-z_]\w*$/.test(word))) return undefined
  const positions = operands.flatMap((word, index) => (formals.has(word) ? [index] : []))
  if (positions.length !== 1) return undefined
  const prefix = operands.slice(0, positions[0]).join('')
  const suffix = operands.slice(positions[0] + 1).join('')
  return prefix || suffix ? { prefix, suffix } : undefined
}

export function pasteChains(value: string[]): string[][] {
  const chains: string[][] = []
  for (let index = 0; index < value.length; index++) {
    if (value[index] !== '##') continue
    const operands = [value[index - 1] ?? '']
    while (value[index] === '##') {
      operands.push(value[index + 1] ?? '')
      index += 2
    }
    chains.push(operands)
  }
  return chains
}
