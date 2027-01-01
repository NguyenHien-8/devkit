import { lazyLanguage, sourceParser } from '../../tree-sitter.ts'

export const rubyLanguage = lazyLanguage(
  import.meta.url,
  '../dist/web-tree-sitter.wasm',
  '../dist/tree-sitter-ruby.wasm',
)

export const parseRuby = sourceParser(
  'ruby',
  rubyLanguage,
  'invalid or unsupported Ruby syntax (tree-sitter-ruby 0.23.1).',
)
