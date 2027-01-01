import { lazyLanguage, sourceParser } from '../../tree-sitter.ts'

export const mojoLanguage = lazyLanguage(
  import.meta.url,
  '../dist/web-tree-sitter.wasm',
  '../dist/tree-sitter-mojo.wasm',
)

export const parseMojo = sourceParser(
  'mojo',
  mojoLanguage,
  'syntax is invalid or unsupported by the pinned Mojo grammar e5905c4+groma1 (modern def syntax; legacy fn is unsupported).',
)
