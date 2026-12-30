import type { Node } from 'web-tree-sitter'

export function storageIsStatic(node: Node): boolean {
  return node.namedChildren.some(child => child.type === 'storage_class_specifier' && child.text === 'static')
}
