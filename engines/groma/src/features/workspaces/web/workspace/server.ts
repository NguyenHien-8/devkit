import { realpath } from 'node:fs/promises'
import path from 'node:path'
import type { WorkSource } from '@devkit/work-source'
import { loadAnnotatedArchitecture } from '../../../../app/core.ts'
import { createProjectSite, type ProjectSite, unopenedProjectSite } from '../../../export/web/project-site.ts'
import { ScannerPool } from '../../../scanning/runtime/pool.ts'
import { loadThemeFiles } from '../../../settings/themes/configured.ts'
import type { RepositoryInitDependencies } from '../../../setup/cli/init-command.ts'
import type { WorkspaceScopeItem } from '../../../visualization/web/payload.ts'
import { directoryIdentity, findRecordProject, type MountedProject } from '../../project-discovery.ts'
import { loadEffectiveProjectProfile } from '../../project-profile.ts'
import { parseExternalProjectTarget, splitSupergraphId, superprojectTreeIfConfigured } from '../../supergraph.ts'
import { type ProjectAccess, projectReads } from '../../workspace-context.ts'
import type { WorkspaceMount } from './mount.ts'

const PROJECTS_PATH = '/projects/'
const LINKED_SEGMENT = 'linked'

function buildScopeItems(
  prefix: string,
  rootTitle: string,
  projects: readonly MountedProject[],
  activeKey: string,
): WorkspaceScopeItem[] {
  if (projects.length === 0) return []
  return [
    {
      key: '',
      title: `All projects (${rootTitle})`,
      href: `${prefix}/`,
      active: activeKey === '',
      found: true,
    },
    ...projects.map(project => ({
      key: project.key,
      title: project.title,
      ...(project.domainTitle === undefined ? {} : { domainTitle: project.domainTitle }),
      href: `${prefix}${PROJECTS_PATH}${encodeURIComponent(project.key)}/`,
      active: project.key === activeKey,
      found: project.found,
    })),
  ]
}

async function resolveDeclaredExternalRoot(
  originRoot: string,
  externalId: string,
): Promise<{ targetRoot: string; originTitle: string } | undefined> {
  const originProfile = await loadEffectiveProjectProfile(originRoot)
  const originTitle = originProfile?.title ?? path.basename(originRoot)
  const superTree = await superprojectTreeIfConfigured(originRoot)
  if (superTree !== undefined) {
    const { projectKey, localId } = splitSupergraphId(externalId)
    const slice =
      projectKey === undefined || projectKey === 'root'
        ? superTree.hasBundle
          ? { root: originRoot }
          : undefined
        : findRecordProject(superTree, projectKey)
    if (slice === undefined) return undefined
    const resolved = await resolveDeclaredExternalRoot(slice.root, localId)
    return resolved === undefined ? undefined : { targetRoot: resolved.targetRoot, originTitle }
  }
  const world = await loadAnnotatedArchitecture(originRoot).catch(() => undefined)
  const element = world?.elements.find(item => item.external && item.id === externalId && item.project !== undefined)
  if (element?.project === undefined) return undefined
  const { folderPath } = parseExternalProjectTarget(element.project)
  const dirInfo = await directoryIdentity(path.resolve(originRoot, folderPath))
  if (dirInfo === undefined) return undefined
  return { targetRoot: dirInfo.canonicalRoot, originTitle }
}

export interface WebSiteRouter {
  fetch(request: Request): Promise<Response>
  open(): Promise<void>
  close(): Promise<void>
}

/**
 * Serves a project or recursive superproject at `/`, any mounted subproject under `/projects/<key>/`, and any
 * declared external DevKit Architecture project under `/linked/<external-id>/` (or `/projects/<key>/linked/<external-id>/`).
 */
export async function createWebSiteRouter(
  repositoryRoot: string,
  options: ProjectAccess & {
    basePath?: string
    workSource?: WorkSource
    workSourceFor?: (root: string) => Promise<WorkSource>
    scan?: boolean
    initDependencies?: Partial<RepositoryInitDependencies>
    themeFiles?: readonly string[]
  } = {},
): Promise<WebSiteRouter> {
  const prefix = options.basePath ?? ''
  if (prefix && !/^\/(?:[\w-]+\/)*[\w-]+$/.test(prefix)) throw new Error('Invalid architecture mount path')
  const root = await realpath(repositoryRoot)
  const canRead = options.canRead ?? (async () => true)
  const scoped = <T>(run: () => T) => projectReads.run(canRead, run)
  const denied = () => new Response('Project access denied', { status: 403 })
  if (!(await canRead(root))) return { fetch: async () => denied(), open: async () => {}, close: async () => {} }
  const access: Required<ProjectAccess> = {
    canRead,
    canWrite: async (target: string) =>
      (await canRead(target)) && (!options.canWrite || (await options.canWrite(target))),
    canScan: async (target: string) =>
      options.scan !== false &&
      (await access.canWrite(target)) &&
      (!options.canScan || (await options.canScan(target))),
    canManagePlugins: async (target: string) =>
      options.scan !== false &&
      (await access.canWrite(target)) &&
      (!options.canManagePlugins || (await options.canManagePlugins(target))),
  }
  const resolvedThemeFiles = options.themeFiles?.map(file => path.resolve(root, file))
  const sessionThemes = await loadThemeFiles(resolvedThemeFiles, root)
  const scannerPool = new ScannerPool()
  const sites = new Map<string, Promise<ProjectSite>>()

  const readScopeItems = async (activeKey: string): Promise<readonly WorkspaceScopeItem[]> => {
    const tree = await superprojectTreeIfConfigured(root)
    return tree === undefined ? [] : buildScopeItems(prefix, tree.title, tree.allProjects, activeKey)
  }

  const rootSite = await scoped(() =>
    createProjectSite(root, {
      ...options,
      scannerPool,
      access,
      themeFiles: resolvedThemeFiles,
      mount: { basePath: prefix, readScopeItems: () => readScopeItems('') },
    }),
  )

  function cachedSite(cacheKey: string, targetRoot: string, mount: WorkspaceMount): Promise<ProjectSite> {
    let existing = sites.get(cacheKey)
    if (existing === undefined) {
      existing = (async () => {
        try {
          const site = await createProjectSite(targetRoot, {
            scannerPool,
            workSourceFor: options.workSourceFor,
            scan: options.scan,
            access,
            mount,
            themeFiles: resolvedThemeFiles,
          })
          await site.open()
          return site
        } catch (cause) {
          return unopenedProjectSite(targetRoot, cause, mount, sessionThemes)
        }
      })()
      sites.set(cacheKey, existing)
    }
    return existing
  }

  async function serveLinked(
    request: Request,
    originRoot: string,
    backUrl: string,
    prefix: string,
    segments: readonly string[],
    search: string,
  ): Promise<Response> {
    const [rawId, ...inside] = segments
    if (!rawId) return new Response('Not found', { status: 404 })
    const externalId = decodeURIComponent(rawId)
    const basePath = `${prefix}/${LINKED_SEGMENT}/${encodeURIComponent(externalId)}`
    if (inside.length === 0) {
      return new Response(null, { status: 308, headers: { Location: `${basePath}/${search}` } })
    }
    const target = await resolveDeclaredExternalRoot(originRoot, externalId)
    if (target === undefined) return new Response('Linked project not found', { status: 404 })
    if (!(await canRead(target.targetRoot))) return denied()
    const site = await cachedSite(`linked:${target.targetRoot}:${backUrl}`, target.targetRoot, {
      basePath,
      workspaceUrl: backUrl,
      workspaceLabel: target.originTitle,
    })
    return site.fetch(request)
  }

  async function serveSubproject(request: Request, pathname: string, search: string): Promise<Response> {
    const tree = await superprojectTreeIfConfigured(root)
    if (tree === undefined) return new Response('Not found', { status: 404 })
    const [rawKey, ...inside] = pathname.slice(PROJECTS_PATH.length).split('/')
    const key = rawKey ? decodeURIComponent(rawKey) : ''
    const project = tree.allProjects.find(item => item.key === key)
    if (project === undefined) return new Response('Not found', { status: 404 })
    if (!project.found) return new Response('Folder not found', { status: 404 })
    if (!(await canRead(project.root))) return denied()
    const basePath = `${prefix}${PROJECTS_PATH}${encodeURIComponent(project.key)}`
    if (inside.length === 0) {
      return new Response(null, { status: 308, headers: { Location: `${basePath}/${search}` } })
    }
    if (inside[0] === LINKED_SEGMENT) {
      return serveLinked(request, project.root, `${basePath}/`, basePath, inside.slice(1), search)
    }
    const site = await cachedSite(`project:${project.key}:${project.root}`, project.root, {
      basePath,
      workspaceUrl: `${prefix}/`,
      readScopeItems: () => readScopeItems(project.key),
    })
    return site.fetch(request)
  }

  return {
    fetch: request =>
      scoped(async () => {
        if (!(await canRead(root))) return denied()
        const url = new URL(request.url)
        if (!url.pathname.startsWith(`${prefix}/`)) return new Response('Not found', { status: 404 })
        const pathname = url.pathname.slice(prefix.length)
        const search = url.search
        if (pathname.startsWith(`/${LINKED_SEGMENT}/`)) {
          return serveLinked(
            request,
            root,
            `${prefix}/`,
            prefix,
            pathname.slice(LINKED_SEGMENT.length + 2).split('/'),
            search,
          )
        }
        if (pathname.startsWith(PROJECTS_PATH)) {
          return serveSubproject(request, pathname, search)
        }
        return rootSite.fetch(request)
      }),
    open: () => scoped(() => rootSite.open()),
    async close() {
      await Promise.all([rootSite.close(), ...[...sites.values()].map(async pending => (await pending).close())])
    },
  }
}
