/** Use the kind number from the compiler that created the node. */
export function is<T extends { readonly kind: number }>(
  node: { readonly kind: number } | undefined,
  kind: number,
): node is T {
  return node !== undefined && node.kind === kind
}
