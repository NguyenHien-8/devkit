import { basicTokenKind } from '../../../../../../../shared/markdown.ts'
export type TokenKind = 'comment' | 'function' | 'keyword' | 'number' | 'string' | 'type'

const tokenPattern =
  /\/\/.*|\/\*.*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b/g

function tokenKind(token: string, rest: string): TokenKind | undefined {
  const basic = basicTokenKind(token, '//')
  if (basic) return basic
  if (/^[A-Z]/.test(token)) return 'type'
  return /^\s*\(/.test(rest) ? 'function' : undefined
}

export interface CodeToken {
  text: string
  kind?: TokenKind
}

/** The same lightweight syntax tokens for browser and terminal source/diff readers. */
export function codeTokens(source: string): CodeToken[] {
  const tokens: CodeToken[] = []
  let offset = 0
  for (const match of source.matchAll(tokenPattern)) {
    if (match.index > offset) tokens.push({ text: source.slice(offset, match.index) })
    offset = match.index + match[0].length
    tokens.push({ text: match[0], kind: tokenKind(match[0], source.slice(offset)) })
  }
  if (offset < source.length) tokens.push({ text: source.slice(offset) })
  return tokens
}
