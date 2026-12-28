import type { WorkSource } from '@groma/work-source'
export interface Site {
  open(): Promise<void>
  close(): Promise<void>
  fetch(request: Request): Promise<Response>
}
export function createWebSiteRouter(root: string, options: {
  scan: boolean
  themeFiles: readonly string[]
  workSourceFor(root: string): Promise<WorkSource>
}): Promise<Site>
export function listProjects(root: string): Promise<{ root: string; key: string; treePath: string }[]>
export function runArchitecture(args: string[], version: string, sourceFor: (root: string) => Promise<WorkSource>): Promise<void>
