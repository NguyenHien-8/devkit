import path from 'node:path'
import { createScanObservation, type ScanDiagnostic, type ScannerPlugin } from '@groma/scanner'
import { withJavaScriptEntries } from '../../entry-points/javascript.ts'
import type { EntrySources } from '../../entry-points/source.ts'
import * as ts from '../../framework-compiler.ts'
import { javaScriptEntries } from './entries.ts'
import { type FileEvidence, javaScriptEvidence } from './evidence.ts'
import { type HttpFacts, javaScriptHttpFacts } from './http.ts'
import { readJavaScriptOutline } from './outline.ts'
import { type JavaScriptSource, javaScriptFiles, javaScriptSource } from './sources.ts'

/** Strict-mode errors on octal literals and escapes, such as `0755` or `'\033'`, which scripts outside strict mode accept. */
const SLOPPY_MODE_ONLY = new Set([1121, 1487, 1488, 1489])

/** Keep recoverable syntax warnings, excluding type-only diagnostics from the JS grammar. */
function parseWarning({ file, syntax, program }: JavaScriptSource): ScanDiagnostic | undefined {
  const first = program
    .getSyntacticDiagnostics()
    .find(diagnostic => diagnostic.code < 8000 && !SLOPPY_MODE_ONLY.has(diagnostic.code))
  if (first === undefined) return undefined
  return {
    severity: 'warning',
    code: 'JAVASCRIPT_SOURCE_INVALID',
    file,
    line: syntax.getLineAndCharacterOfPosition(first.pos).line + 1,
    message: `The file does not parse, so it contributes no evidence: ${first.text}`,
  }
}

/** A warning for a file that parses but whose names the compiler cannot resolve within the call stack. */
function tooDeepWarning({ file }: JavaScriptSource): ScanDiagnostic {
  return {
    severity: 'warning',
    code: 'JAVASCRIPT_SOURCE_TOO_DEEP',
    file,
    message:
      "The compiler exhausted the call stack resolving the file's names, as it can on a large generated bundle, so the file contributes no evidence.",
  }
}

/** What one file contributes to the observation. */
interface ScannedSource {
  file: string
  evidence: Pick<FileEvidence, 'operations' | 'invocations' | 'symbols'>
  facts: HttpFacts
}

/** What one file contributes, or the warning that says why it contributes nothing. */
async function scanSource(source: JavaScriptSource): Promise<ScannedSource | ScanDiagnostic> {
  const invalid = parseWarning(source)
  if (invalid !== undefined) return invalid
  const evidence = javaScriptEvidence(source.file, source.syntax)
  // The HTTP facts name operations, so they are read after the evidence that records them.
  const facts = await javaScriptHttpFacts(source, evidence)
  // With its operations but without its HTTP facts a file would look read, so a file too deep to read contributes nothing.
  if (facts === 'too-deep') return tooDeepWarning(source)
  const { symbols, operations, invocations } = evidence
  return { file: source.file, evidence: { symbols, operations, invocations }, facts }
}

export default {
  id: 'javascript',
  listSourceFiles: async (_root, _settings, candidates) => javaScriptFiles(candidates),
  async checkReadiness(_root, _settings, files) {
    if (!javaScriptFiles(files).length) {
      throw new Error('javascript: No JavaScript source files were found in the Git repository.')
    }
  },
  async scan(root, _settings, files) {
    const sources = javaScriptFiles(files)
    if (!sources.length) return undefined
    const scanned: ScannedSource[] = []
    const warnings: ScanDiagnostic[] = []
    const inputs: EntrySources = { imports: new Map(), entries: [] }
    const selected = new Set(sources)
    let index = 0
    // Release each file's program before loading another. A stack trap invalidates the
    // entire WASM instance, so continue at the next file in a fresh session.
    while (index < sources.length) {
      await ts.withCompiler(
        root,
        async () => {
          while (index < sources.length) {
            const source = await javaScriptSource(root, sources[index++])
            const result = await scanSource(source)
            if ('severity' in result) {
              warnings.push(result)
              selected.delete(source.file)
              if (result.code === 'JAVASCRIPT_SOURCE_TOO_DEEP') {
                ts.compiler().discard()
                return
              }
            } else {
              const { targets, entries } = await javaScriptEntries(root, source, selected)
              inputs.imports.set(source.file, targets)
              inputs.entries.push(...entries)
              scanned.push(result)
            }
            source.program.dispose()
          }
        },
        true,
      )
    }
    for (const [file, targets] of inputs.imports)
      inputs.imports.set(
        file,
        targets.filter(target => selected.has(target)),
      )
    const symbols = new Map(scanned.map(({ file, evidence }) => [file, evidence.symbols]))
    return withJavaScriptEntries(
      root,
      createScanObservation({
        scanner: { id: 'javascript', technology: 'javascript', engine: 'typescript-sdk', engineVersion: ts.version },
        roots: [{ id: 'javascript-source', kind: 'source-group', name: path.basename(root) }],
        files: sources.map(file => ({ file, symbols: symbols.get(file) ?? [], roots: ['javascript-source'] })),
        operations: scanned.flatMap(({ evidence }) => evidence.operations),
        invocations: scanned.flatMap(({ evidence }) => evidence.invocations),
        httpEndpoints: scanned.flatMap(({ facts }) => facts.httpEndpoints),
        httpRequests: scanned.flatMap(({ facts }) => facts.httpRequests),
        diagnostics: [
          {
            severity: 'info',
            code: 'JAVASCRIPT_SOURCE_SCOPE',
            message:
              'Source syntax only. Module loading, dynamic dispatch, framework wiring and external symbols remain unresolved.',
          },
          ...warnings,
        ],
      }),
      inputs,
      files,
    )
  },
  // Every file this scanner owns is a JavaScript source, so no reference is filtered out here.
  readCodeStructure: readJavaScriptOutline,
} satisfies ScannerPlugin
