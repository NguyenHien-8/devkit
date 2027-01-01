import { lazyLanguage, sourceParser } from '../../tree-sitter.ts'

/** The grammar release this package bundles; it is also the observation's engine version. */
export const grammarVersion = '0.3.5'

const elixirLanguage = lazyLanguage(import.meta.url, '../dist/web-tree-sitter.wasm', '../dist/tree-sitter-elixir.wasm')

export const parseElixir = sourceParser(
  'elixir',
  elixirLanguage,
  `invalid or unsupported Elixir syntax (tree-sitter-elixir ${grammarVersion}).`,
)
