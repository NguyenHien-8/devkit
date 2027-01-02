import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { ScanDiagnostic, ScanSourceUnit } from '@groma/scanner'
import {
  CompilerOptionsResolver,
  createVueLanguagePlugin,
  forEachEmbeddedCode,
  type RawVueCompilerOptions,
  SourceMap,
  VueVirtualCode,
} from '@vue/language-core'
import { serviceScriptRE } from '@vue/language-core/lib/plugins/vue-tsx.js'
import { toPosixRelative as relative } from '../../../../src/shared/repository-path.ts'
import { requireValue } from '../../../../src/shared/require-value.ts'
import * as ts from '../../framework-compiler.ts'
import { failDiagnostics, hasDependency, nearestTsConfig } from '../../typescript-project.ts'

// Vue asks for version discovery and syntax helpers. Programs and resolution belong to TS 7.
export const vueTypeScript = {
  ...ts,
  // Vue creates an unnamed empty TS block for template-only components.
  // The SDK requires a filename even for a syntax tree that never enters the program.
  createSourceFile(file: string, text: string) {
    return ts.createSourceFile(file || 'template-only.ts', text)
  },
  findConfigFile(directory: string, exists: (file: string) => boolean, name: string) {
    for (let current = path.resolve(directory); ; current = path.dirname(current)) {
      const file = path.join(current, name)
      if (exists(file)) return file
      if (current === path.dirname(current)) return undefined
    }
  },
}

export function nodeAt(node: ts.Node, position: number): ts.Node {
  let result = node
  node.forEachChild(child => {
    if (child.getStart() <= position && child.end > position) result = nodeAt(child, position)
  })
  return result
}

function configWithVue(configFile: string, parsed: ts.ParsedCommandLine) {
  const resolver = new CompilerOptionsResolver(vueTypeScript, file => {
    if (!ts.fileExists(file)) return undefined
    const text = readFileSync(file, 'utf8')
    // Type-only Vue stubs may omit the package version. Let Volar use its default target.
    if (path.basename(file) === 'package.json' && typeof JSON.parse(text).version !== 'string') return undefined
    return text
  })
  const active = new Set<string>()
  function apply(file: string, value: unknown) {
    if (!value || typeof value !== 'object' || active.has(file)) return
    const raw = value as { extends?: string | string[]; vueCompilerOptions?: RawVueCompilerOptions }
    active.add(file)
    for (const reference of [raw.extends ?? []].flat()) {
      if (typeof reference !== 'string') continue
      const base = ts.compiler().baseConfig(file, reference)
      if (base?.raw) apply(base.file, base.raw)
    }
    // Volar loads configured plugins with require(). Scanning must never run project code.
    const { plugins: _plugins, ...settings } = raw.vueCompilerOptions ?? {}
    resolver.addConfig(settings, path.dirname(file))
    active.delete(file)
  }
  apply(configFile, parsed.raw)
  const vueOptions = resolver.build()
  const plugin = createVueLanguagePlugin<string>(vueTypeScript, parsed.options, vueOptions, id => id)
  return { configFile, vueOptions, plugin, parsed }
}

function readConfig(configFile: string) {
  return configWithVue(configFile, ts.compiler().api.parseConfigFile(configFile))
}

function inferredConfig(root: string, sources: readonly string[]) {
  return configWithVue(
    path.join(root, 'package.json'),
    ts.compiler().api.parseJsonConfigFileContent(
      {
        compilerOptions: {
          allowJs: true,
          target: 'ESNext',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          jsx: 'preserve',
        },
        files: sources,
      },
      { configDirectory: root },
    ),
  )
}

/**
 * The config that compiles a package's SFCs. A solution config, such as Nuxt 4's, names no source and references the
 * configs that do, which a framework may generate: the first existing one that includes one of the package's SFCs
 * compiles it. Without such a config, as in a checkout the framework has not prepared yet, the solution config stays.
 */
function sourceConfig(configFile: string, assigned: Set<string>) {
  const config = readConfig(configFile)
  if (config.parsed.fileNames.length) return config
  for (const reference of config.parsed.projectReferences ?? []) {
    const referencedFile = ts.resolveProjectReferencePath(reference)
    if (!ts.fileExists(referencedFile)) continue
    const referenced = readConfig(referencedFile)
    if (referenced.parsed.fileNames.some(file => file.endsWith('.vue') && assigned.has(path.resolve(file))))
      return referenced
    // The SDK enumerates TS and JS, but does not expand the Vue extension in an include glob.
    const { include, exclude, files } = referenced.parsed.raw as {
      include?: string[]
      exclude?: string[]
      files?: string[]
    }
    if (files && !include) continue
    const globs = (patterns: string[] = []) =>
      patterns.map(
        pattern =>
          new Bun.Glob((/[*?.]/.test(path.posix.basename(pattern)) ? pattern : `${pattern}/**/*`).replace(/^\.\//, '')),
      )
    const included = globs(include ?? ['**/*'])
    const excluded = globs(exclude)
    for (const source of assigned) {
      if (!source.endsWith('.vue')) continue
      const file = relative(path.dirname(referencedFile), source)
      if (included.some(glob => glob.match(file)) && !excluded.some(glob => glob.match(file))) return referenced
    }
  }
  return config
}

/** The `['default']` index of `typeof import('./GameTile.vue')['default']`: the component an SFC exports. */
function defaultExport(index: ts.TypeNode): boolean {
  return ts.isLiteralTypeNode(index) && ts.isStringLiteral(index.literal) && index.literal.text === 'default'
}

/** Vue resolves a template tag such as `<game-tile>` to the PascalCase name `GameTile` that GlobalComponents declares. */
function pascalCase(tag: string): string {
  return tag
    .replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())
    .replace(/^\w/, letter => letter.toUpperCase())
}

export class VueProject {
  readonly program: ts.Program
  readonly checker: ts.TypeChecker
  readonly files: ts.SourceFile[]
  readonly root: string
  readonly options
  readonly diagnostics: ScanDiagnostic[]
  /** Vue's GlobalComponents interface with the augmentations the program loads; absent when Vue is not installed. */
  private readonly globals: ts.Type | undefined
  private readonly scripts = new Map<string, string>()
  private readonly components = new Map<string, VueVirtualCode>()
  private readonly mappings = new Map<string, SourceMap>()
  /** The scanner's files, the only repository files the project reads beyond what the compiler follows. */
  private readonly readable: ReadonlySet<string>

  constructor(
    root: string,
    repositoryRoot: string,
    sources: readonly string[],
    owners: ReadonlyMap<string, string>,
    files: ReadonlySet<string>,
  ) {
    this.root = repositoryRoot
    this.readable = files
    const assigned = new Set(sources.map(file => path.resolve(repositoryRoot, file)))
    // A file the config includes is this project's source when it is among the scanner's files and no nested project
    // owns it. A file outside the repository, which a config may include, is compiler context.
    const selected = (file: string) => {
      const local = relative(repositoryRoot, file)
      return (owners.get(local) ?? root) === root && (local.startsWith('../') || files.has(local))
    }
    const declaredConfig = nearestTsConfig(root, repositoryRoot, files)
    const { configFile, vueOptions, plugin, parsed } = declaredConfig
      ? sourceConfig(declaredConfig, assigned)
      : inferredConfig(root, [...assigned])
    this.options = vueOptions
    failDiagnostics(
      ts,
      'Vue',
      parsed.errors.filter(item => item.code !== 5083 && item.code !== 18003),
    )
    this.diagnostics = parsed.errors
      .filter(item => item.code === 5083)
      .map(item => ({
        severity: 'warning',
        code: 'vue-missing-config-base',
        file: relative(repositoryRoot, configFile),
        message: `The extended TypeScript config is absent; source uses the available settings. ${item.text}`,
      }))
    const { api, virtual } = ts.compiler()
    const options = { ...parsed.options, noEmit: true, allowJs: true, allowArbitraryExtensions: true }
    // Materialize only selected virtual scripts. Preserve their authored names and Volar mappings.
    for (const file of assigned) {
      if (!file.endsWith('.vue') || !selected(file)) continue
      const id = file.replaceAll(path.sep, '/')
      const text = readFileSync(file, 'utf8')
      const snapshot = {
        getLength: () => text.length,
        getText: (from: number, to: number) => text.slice(from, to),
        getChangeRange: () => undefined,
      }
      const code = plugin.createVirtualCode?.(id, 'vue', snapshot, { getAssociatedScript: () => undefined })
      if (!(code instanceof VueVirtualCode)) throw new Error(`Invalid Vue component ${file}`)
      plugin.disposeVirtualCode?.(id, code)
      const service = requireValue([...forEachEmbeddedCode(code)].find(embedded => serviceScriptRE.test(embedded.id)))
      const script = service.snapshot
      const extension = service.id.slice('script_'.length)
      // TypeScript infers the script dialect from the filename. Keep the virtual
      // extension internal and never shadow a file on disk.
      let name = `${id}.${extension}`
      for (let i = 1; ts.fileExists(name); i++) name = `${id}.${i}.${extension}`
      virtual.set(name, script.getText(0, script.getLength()))
      this.scripts.set(id, name)
      this.components.set(name, code)
      this.mappings.set(name, new SourceMap(service.mappings))
      this.validateSfc(id)
    }
    const fallback = api.createModuleResolver(options)
    const resolver = api.createModuleResolver(options, {
      resolveModuleName: (name, directory, mode) => {
        const file = path.resolve(directory, name).replaceAll(path.sep, '/')
        const script = name.startsWith('.') && this.scripts.get(file)
        if (script) return { resolvedFileName: script }
        return fallback.resolveModuleName(name, directory, mode).resolvedModule
      },
    })
    const roots = [
      ...new Set([
        ...assigned,
        ...parsed.fileNames.filter(file => selected(file) || !ts.fileExists(file) || /\.d\.[cm]?ts$/.test(file)),
      ]),
    ]
    this.program = api.createProgram(
      roots.map(file => this.scriptName(file)),
      options,
      { moduleResolver: resolver },
    )
    failDiagnostics(
      ts,
      'Vue',
      this.program
        .getSyntacticDiagnostics()
        .map(item => ({ ...item, fileName: item.fileName && this.authored(item.fileName) })),
    )
    this.diagnostics.push(
      ...this.program
        .getProgramDiagnostics()
        .filter(item => item.code === 6053)
        .map(item => ({
          severity: 'warning' as const,
          code: 'vue-missing-config-source',
          file: relative(repositoryRoot, configFile),
          message: `A declared TypeScript source is absent; available source was still scanned. ${item.text}`,
        })),
    )
    this.checker = this.program.getProject().checker
    const vueResolution = fallback.resolveModuleName('vue', root).resolvedModule
    const vueSource = vueResolution && this.program.getSourceFile(vueResolution.resolvedFileName)
    // The checker's module symbol includes augmentations such as `declare module 'vue'`.
    const vueModule = vueSource && this.checker.getSymbolAtLocation(vueSource)
    const exported =
      vueModule && this.checker.getExportsOfModule(vueModule).find(symbol => symbol.name === 'GlobalComponents')
    this.globals = exported && this.checker.getDeclaredTypeOfSymbol(exported)
    this.files = ts
      .sources(this.program, file => selected(this.authored(file)) && !file.includes('/node_modules/'))
      .filter(source => this.owned(source))
  }

  /** Only selected repository source can contribute operations; other compiler inputs are context. */
  owned(source: ts.SourceFile): boolean {
    return (
      !source.isDeclarationFile &&
      !relative(this.root, this.authored(source.fileName)).startsWith('../') &&
      !source.fileName.includes('/node_modules/') &&
      this.readable.has(relative(this.root, this.authored(source.fileName)))
    )
  }

  /**
   * The owned SFCs that GlobalComponents declares for a template tag, in the form Nuxt and unplugin-vue-components
   * generate for components registered in every template: `GameTile: typeof import('./GameTile.vue')['default']`.
   */
  globalComponents(tag: string): VueVirtualCode[] {
    return (this.globals?.getProperty(pascalCase(tag))?.declarations ?? []).flatMap(handle => {
      const declaration = handle.resolve()
      const type = declaration && ts.isPropertySignature(declaration) ? declaration.type : undefined
      if (
        !type ||
        !ts.isIndexedAccessTypeNode(type) ||
        !ts.isImportTypeNode(type.objectType) ||
        !defaultExport(type.indexType)
      )
        return []
      const source = this.checker.getTypeFromTypeNode(type.objectType).getSymbol()?.valueDeclaration?.resolve()
      const sfc = source && ts.isSourceFile(source) && this.owned(source) && this.sfc(source.fileName)
      return sfc ? [sfc] : []
    })
  }

  private scriptName(file: string): string {
    return this.scripts.get(file.replaceAll(path.sep, '/')) ?? file
  }

  sfc(file: string): VueVirtualCode | undefined {
    return this.components.get(this.scriptName(file))
  }

  authored(file: string): string {
    return this.sfc(file)?.fileName ?? file
  }

  source(file: string) {
    return this.program.getSourceFile(this.scriptName(file))
  }

  sourceUnit(file: string): ScanSourceUnit | undefined {
    const sfc = this.sfc(file)
    if (!sfc) return undefined
    const primary = relative(this.root, sfc.fileName)
    const blocks = [sfc.ir.script, sfc.ir.template, ...sfc.ir.styles]
    const companions = blocks.flatMap(block => {
      const src = block?.attrs.src
      if (typeof src !== 'string' || !src.startsWith('.')) return []
      // A companion outside the scanner's files is never read, so it stays out of the unit.
      const member = relative(this.root, path.resolve(path.dirname(file), src))
      return this.readable.has(member) ? [member] : []
    })
    return { primary, files: [primary, ...companions] }
  }

  private validateSfc(file: string): void {
    const sfc = this.sfc(file)
    if (!sfc) return
    if (sfc.ir.scriptSetup && (sfc.ir.scriptSetup.attrs.src !== undefined || sfc.ir.script?.attrs.src !== undefined)) {
      throw new Error(`${file}: script setup cannot use src or be combined with an external script block`)
    }
    const template = sfc.ir.template
    const errors = template?.ast
      ? (sfc.vueSfc?.errors ?? [])
      : [...(sfc.vueSfc?.errors ?? []), ...(template?.errors ?? [])]
    if (errors.length)
      throw new Error(`${file}: ${errors.map(error => (typeof error === 'string' ? error : error.message)).join('\n')}`)
    for (const error of template?.errors ?? []) {
      this.diagnostics.push({
        severity: 'warning',
        code: 'vue-template-codegen',
        file: relative(this.root, file),
        message: error.message,
        ...(error.loc ? { line: this.line(file, requireValue(template).startTagEnd + error.loc.start.offset) } : {}),
      })
    }
  }

  private mapping(file: string) {
    return this.mappings.get(this.scriptName(file))
  }

  /** Query compiler nodes through Volar mappings, never generated identifier spellings. */
  nodes(file: string, position: number): ts.Node[] {
    const source = this.source(file)
    if (!source) return []
    const mapping = this.mapping(file)
    if (!mapping) return [nodeAt(source, position)]
    return [...mapping.toGeneratedLocation(position)].map(([offset]) => nodeAt(source, offset))
  }

  position(node: ts.Node): number | undefined {
    const mapping = this.mapping(node.getSourceFile().fileName)
    if (!mapping) return node.getStart()
    const positions = new Set([...mapping.toSourceLocation(node.getStart())].map(([offset]) => offset))
    return positions.size === 1 ? [...positions][0] : undefined
  }

  text(file: string): string {
    return this.sfc(file)?.ir.content ?? requireValue(this.source(file)).text
  }

  line(file: string, position: number): number {
    return this.text(file).slice(0, position).split('\n').length
  }
}

/** The Vue project in `root`, which reads only the scanner's `files`, or none when its manifest there declares no Vue. */
export function vueProject(
  root: string,
  repositoryRoot: string,
  files: readonly string[],
  sources: readonly string[] = files.filter(file => /\.(?:vue|[cm]?[jt]sx?)$/.test(file)),
  owners: ReadonlyMap<string, string> = new Map(),
) {
  const readable = new Set(files)
  const manifestFile = path.join(root, 'package.json')
  if (!readable.has(relative(repositoryRoot, manifestFile))) return undefined
  const manifest: Record<string, unknown> = JSON.parse(readFileSync(manifestFile, 'utf8'))
  if (!hasDependency(manifest, 'vue')) return undefined
  try {
    return { manifest, project: new VueProject(root, repositoryRoot, sources, owners, readable) }
  } catch (error) {
    throw new Error(`VUE_SOURCE_INVALID: Check the project configuration and Vue syntax. ${error}`)
  }
}
