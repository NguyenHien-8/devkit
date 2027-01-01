export interface SavedElement {
  id: string
  kind: 'actor' | 'system' | 'container' | 'component'
  title: string
  status: string
  description: string
  body: string
  files: string[]
}

export interface SavedFlow {
  id: string
  title: string
  description: string
  /** The flow's Markdown: its overview and its table of steps. */
  body: string
}

export interface ReferenceQuery {
  root: string
  readText(path: string): Promise<string>
  ids: readonly string[]
  cacheKey?: object
  modifiedFiles?: readonly string[]
  sources?: readonly string[]
  renamed?(paths: string[]): Promise<string[]>
}
export function hasArchitecture(root: string): boolean
export function queryReferences(query: ReferenceQuery): Promise<{ elements: SavedElement[]; flows: SavedFlow[] }>
