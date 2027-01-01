import { existsSync } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { relativeDisplayPath } from '../../../../../shared/text.ts'
import { gromaDirectories } from '../../infrastructure/architecture-location.ts'
import { GromaFileSystem } from '../../infrastructure/groma-filesystem.ts'
import { kebabCase } from '../../shared/naming.ts'
import { itemAt, requireValue } from '../../shared/require-value.ts'
import { loadProjectProfile } from './project-profile.ts'
import { hasArchitectureBundle } from './project-state.ts'
import { inSnapshot, projectReads, type WorkspaceMember, workspaceChildren } from './workspace-context.ts'

const MAX_PROJECT_DEPTH = 16

export interface MountedProject {
  /** Unique URL-safe key within the opened superproject, such as `shop-fe` or `commerce-api`. */
  key: string
  /** Slash-joined path of keys from the opened root, such as `commerce/shop-fe`. */
  treePath: string
  /** Path string relative to the opened root, such as `./commerce/shop-fe`. */
  relativePath: string
  /** Absolute repository root on disk. */
  root: string
  /**Canonical device and inode identity when the folder exists on disk. */
  identity?: string
  title: string
  description?: string
  /** Key of the immediate mounted superproject above this node, when nested. */
  parentKey?: string
  /** Display title of the immediate mounted superproject above this node, when nested. */
  domainTitle?: string
  found: boolean
  /** True when this node has its own index.md and project.md bundle. */
  hasBundle: boolean
  /**
   * True when this workspace node has projects of its own, so it is a superproject that stores
   * cross-repository relationships and flows. `children` cannot tell: a shared checkout is listed under one parent only.
   */
  mountsProjects: boolean
  error?: string
  children: MountedProject[]
}

export interface ProjectTree {
  root: string
  title: string
  description?: string
  hasBundle: boolean
  /** Direct children listed in root's config.json. */
  children: MountedProject[]
  /**
   * Every distinct mounted node in pre-order (superprojects and leaf projects), including a leaf repository without
   * Groma records. The project switcher (`/projects/<key>/`) and revision tuples (`<key>=<commit>`) address any of them.
   */
  allProjects: MountedProject[]
  /**
   * Mounted nodes whose Groma records the combined map reads: an architecture bundle, a superproject's
   * relationships.md and flows/, or both. findRecordProject() finds the one that a combined-map key names.
   */
  recordProjects: MountedProject[]
  /** The record projects with an architecture bundle, which are scanned, linted and loaded as map slices. */
  architectureProjects: MountedProject[]
}

/**
 * The mounted project whose records a key from the combined map names: the key of an element ID, such as `commerce`
 * in `commerce::checkout`, or the first segment of a file path, such as `commerce/groma/flows/checkout.md`.
 * The project switcher and revision tuples look keys up in allProjects instead, because they address every mounted
 * project, including a leaf repository without Groma records.
 */
export function findRecordProject(tree: ProjectTree, key: string): MountedProject | undefined {
  return tree.recordProjects.find(project => project.key === key)
}

function hasInitializedGromaMarker(folder: string): boolean {
  const filesystem = GromaFileSystem.find(folder)
  if (filesystem === undefined) return false
  return filesystem.exists('config.json') || hasArchitectureBundle(filesystem)
}

/**
 * Finds the nearest Groma project at or above `startDir`, stopping at any uninitialized `.git` boundary
 * (directory or worktree/submodule file) or `$HOME` so foreign directories never inherit an unrelated parent.
 */
export function findGromaRoot(startDir: string): string | undefined {
  const home = path.resolve(os.homedir())
  let current = path.resolve(startDir)
  for (;;) {
    if (workspaceChildren(current)?.length) return current
    // The parent of a nested bundle also looks like a legacy project.
    const insideLocation = gromaDirectories.some(dir => {
      const parent = path.dirname(path.normalize(dir))
      return parent !== '.' && current.endsWith(path.sep + parent) && existsSync(path.join(current, path.basename(dir)))
    })
    if ((!insideLocation || existsSync(path.join(current, '.git'))) && hasInitializedGromaMarker(current))
      return current
    if (existsSync(path.join(current, '.git'))) return undefined
    const parent = path.dirname(current)
    if (parent === current || parent === home) return undefined
    current = parent
  }
}

/** Canonical `(dev, ino)` identity of an existing directory, following symlinks. */
export async function directoryIdentity(
  folder: string,
): Promise<{ canonicalRoot: string; identity: string } | undefined> {
  try {
    const canonicalRoot = await realpath(folder)
    const allowed = projectReads.getStore()
    if (allowed && !(await allowed(canonicalRoot))) return undefined
    const info = await stat(canonicalRoot, { bigint: true })
    if (!info.isDirectory()) return undefined
    return { canonicalRoot, identity: `${info.dev}:${info.ino}` }
  } catch {
    return undefined
  }
}

function formatRelative(fromRoot: string, targetRoot: string): string {
  const rel = path.relative(fromRoot, targetRoot).split(path.sep).join('/')
  return relativeDisplayPath(rel)
}

function assignUniqueKeys(nodes: MountedProject[]): void {
  const baseSlug = (node: MountedProject) => node.key || kebabCase(path.basename(node.root)) || 'project'
  const counts = new Map<string, number>()
  for (const node of nodes) {
    const slug = baseSlug(node)
    counts.set(slug, (counts.get(slug) ?? 0) + 1)
  }
  const used = new Set(['root']) // The combined map owns this key.
  for (const node of nodes) {
    const slug = baseSlug(node)
    const parentSlug = kebabCase(path.basename(path.dirname(node.root)))
    let candidate = (counts.get(slug) ?? 0) > 1 && parentSlug !== '' ? `${parentSlug}-${slug}` : slug
    let suffix = 2
    while (used.has(candidate)) {
      candidate = `${slug}-${suffix++}`
    }
    used.add(candidate)
    node.key = candidate
  }
}

function assignTreePaths(children: MountedProject[], prefix = ''): void {
  for (const child of children) {
    child.treePath = prefix === '' ? child.key : `${prefix}/${child.key}`
    for (const nested of child.children) {
      nested.parentKey = child.key
      nested.domainTitle = child.title
    }
    assignTreePaths(child.children, child.treePath)
  }
}

function blockedProjectNode(
  resolved: string,
  relativePath: string,
  error: string,
  found: boolean,
  identity?: string,
): MountedProject {
  return {
    key: '',
    treePath: '',
    relativePath,
    root: resolved,
    ...(identity === undefined ? {} : { identity }),
    title: path.basename(resolved),
    found,
    hasBundle: false,
    mountsProjects: false,
    error,
    children: [],
  }
}

function nodeInitError(
  hasBundle: boolean,
  canonicalRoot: string,
  relativePath: string,
  hasChildren: boolean,
): string | undefined {
  if (hasBundle || hasChildren) return undefined
  return GromaFileSystem.find(canonicalRoot) === undefined
    ? `DevKit Architecture is not initialized in ${relativePath}`
    : undefined
}

function checkVisitGuard(
  dirInfo: { canonicalRoot: string; identity: string } | undefined,
  resolved: string,
  relativePath: string,
  ancestors: ReadonlySet<string>,
  visited: ReadonlyMap<string, MountedProject>,
  depth: number,
): 'skip' | MountedProject | undefined {
  if (dirInfo === undefined)
    return blockedProjectNode(resolved, relativePath, `Folder not found: ${relativePath}`, false)
  if (ancestors.has(dirInfo.identity))
    return blockedProjectNode(
      dirInfo.canonicalRoot,
      relativePath,
      `Cycle in configured projects at ${relativePath}`,
      true,
      dirInfo.identity,
    )
  if (visited.has(dirInfo.identity)) return 'skip'
  if (depth > MAX_PROJECT_DEPTH)
    return blockedProjectNode(
      dirInfo.canonicalRoot,
      relativePath,
      `Maximum project nesting depth (${MAX_PROJECT_DEPTH}) exceeded at ${relativePath}`,
      true,
      dirInfo.identity,
    )
  return undefined
}

/** Resolves the complete recursive project tree rooted at `repositoryRoot`, guarding cycles and deduplicating diamonds. */
export async function resolveProjectTree(repositoryRoot: string): Promise<ProjectTree> {
  const root = path.resolve(repositoryRoot)
  const rootProfile = await loadProjectProfile(root).catch(() => undefined)
  const rootDirInfo = await directoryIdentity(root)
  const filesystem = GromaFileSystem.find(root)
  const rootHasBundle = hasArchitectureBundle(filesystem)
  const members = workspaceChildren(root)
  const visited = new Map<string, MountedProject>()
  const ordered: MountedProject[] = []

  async function visit(
    targetPath: string,
    ancestors: ReadonlySet<string>,
    depth: number,
    parent: string,
  ): Promise<MountedProject | undefined> {
    const resolved = path.resolve(targetPath)
    const relativePath = formatRelative(root, resolved)
    const dirInfo = await directoryIdentity(resolved)
    const guarded = checkVisitGuard(dirInfo, resolved, relativePath, ancestors, visited, depth)
    if (guarded === 'skip') return undefined
    if (guarded !== undefined) {
      ordered.push(guarded)
      return guarded
    }

    const { canonicalRoot, identity } = requireValue(dirInfo)
    const profile = await loadProjectProfile(canonicalRoot).catch(() => undefined)
    const hasBundle = hasArchitectureBundle(GromaFileSystem.find(canonicalRoot))
    const children = workspaceChildren(canonicalRoot) ?? []
    const uninitializedError = nodeInitError(hasBundle, canonicalRoot, relativePath, children.length > 0)

    const member = workspaceChildren(parent)?.find(entry => path.resolve(entry.path) === resolved)
    const node: MountedProject = {
      key: member ? kebabCase(member.id) : '',
      treePath: '',
      relativePath,
      root: canonicalRoot,
      identity,
      title: member?.name ?? profile?.title ?? path.basename(resolved),
      ...(profile?.description === undefined ? {} : { description: profile.description }),
      found: true,
      hasBundle,
      mountsProjects: children.length > 0,
      ...(uninitializedError === undefined ? {} : { error: uninitializedError }),
      children: [],
    }
    visited.set(identity, node)
    ordered.push(node)

    const nextAncestors = new Set([...ancestors, identity])
    for (const { path: rel } of children) {
      const child = await visit(path.resolve(canonicalRoot, rel), nextAncestors, depth + 1, canonicalRoot)
      if (child !== undefined) node.children.push(child)
    }
    return node
  }

  const initialAncestors = new Set<string>(rootDirInfo === undefined ? [] : [rootDirInfo.identity])
  const children: MountedProject[] = []
  for (const { path: rel } of members ?? []) {
    const child = await visit(path.resolve(root, rel), initialAncestors, 1, root)
    if (child !== undefined) children.push(child)
  }

  assignUniqueKeys(ordered)
  assignTreePaths(children)

  const recordProjects = ordered.filter(
    project => project.found && project.error === undefined && (project.hasBundle || project.mountsProjects),
  )
  return {
    root,
    title: rootProfile?.title ?? path.basename(root),
    ...(rootProfile?.description === undefined ? {} : { description: rootProfile.description }),
    hasBundle: rootHasBundle,
    children,
    allProjects: ordered,
    recordProjects,
    architectureProjects: recordProjects.filter(project => project.hasBundle),
  }
}

/** Resolves `--in <selector>` by key, treePath, relative path, or unambiguous folder basename. */
export function selectMountedProject(tree: ProjectTree, selector: string): MountedProject {
  const trimmed = selector.trim().replace(/^\.\//, '').replace(/\/+$/, '')
  const exact = tree.allProjects.find(
    project =>
      project.key === trimmed || project.treePath === trimmed || project.relativePath.replace(/^\.\//, '') === trimmed,
  )
  if (exact !== undefined) return exact

  const byBasename = tree.allProjects.filter(project => path.basename(project.root) === trimmed)
  if (byBasename.length === 1) return itemAt(byBasename, 0)
  if (byBasename.length > 1) {
    throw new Error(
      `Ambiguous project "${selector}". Choose one of: ${byBasename.map(item => item.treePath).join(', ')}`,
    )
  }
  const available = tree.allProjects.map(item => item.key).join(', ')
  throw new Error(
    available === ''
      ? `No child projects are configured in ${tree.root}.`
      : `Unknown project "${selector}". Available projects: ${available}`,
  )
}

/** Read a materialized revision under the authorized tree, preserving the keys of each project. */
export function inProjectSnapshot<T>(tree: ProjectTree, slot: (root: string) => string, read: () => T): T {
  const registry = new Map<string, WorkspaceMember[]>()
  for (const node of [tree, ...tree.allProjects]) {
    registry.set(
      slot(node.root),
      node.children.map(child => ({
        id: child.key,
        name: child.title,
        path: slot(child.root),
      })),
    )
  }
  return inSnapshot(registry, read)
}
