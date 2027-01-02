import type { ScanHttpEndpoint, ScanHttpRequest } from '@groma/scanner'
import * as ts from '../../framework-compiler.ts'
import { withOrder } from '../../http-order.ts'
import type { RouterCompiler, RouterContext } from '../../http-routers.ts'
import { routerEndpoints, serveEndpoints } from '../../http-routes.ts'
import type { Node } from '../../http-syntax.ts'
import { heldAt, urlContext } from '../../http-values.ts'
import type { FileEvidence } from './evidence.ts'
import { httpRequest } from './http-requests.ts'
import type { JavaScriptSource } from './sources.ts'

function compilerNode(node: Node): ts.Node {
  return node as unknown as ts.Node
}

/**
 * The shared readers' context over this one file. The file is read alone, so a value from another file
 * is one the scan cannot see, and exporting a router hands it to files the scan never reads.
 */
function fileContext({ file, syntax, program }: JavaScriptSource, evidence: FileEvidence): RouterContext {
  const context = urlContext(
    ts as typeof ts & RouterCompiler,
    ts.frameworkChecker(program.getProject().checker),
    [syntax],
    true,
  )
  const operationAt = (node: Node): string => evidence.operationAt(compilerNode(node))
  return {
    ...context,
    frameworks: new Set(['express', 'fastify', 'hono', 'koa']),
    exportsHandOff: true,
    async handlerOperation(handler, registration) {
      const held = handler === undefined ? undefined : await heldAt(context, handler)
      return typeof held === 'object' && ts.isFunctionLike(compilerNode(held.node))
        ? operationAt(held.node)
        : operationAt(registration)
    },
    callerOperation: operationAt,
    // The readers see no other file, so every node they ask about is in this one.
    file: () => file,
  }
}

export interface HttpFacts {
  httpEndpoints: ScanHttpEndpoint[]
  httpRequests: ScanHttpRequest[]
}

/** The HTTP facts the shared readers find in one file, named against the operations its evidence already recorded. */
async function statedFacts(
  context: RouterContext,
  source: JavaScriptSource,
  evidence: FileEvidence,
): Promise<HttpFacts> {
  const httpRequests: ScanHttpRequest[] = []
  for (const call of evidence.calls) {
    const request = await httpRequest(context, call)
    if (request !== undefined) httpRequests.push({ operation: evidence.operationAt(call), ...request })
  }
  const placed = await routerEndpoints(context, [source.syntax], evidence.calls)
  return { httpEndpoints: [...withOrder(placed), ...(await serveEndpoints(context, evidence.calls))], httpRequests }
}

/** Whether the runtime ran out of call stack, which Bun and Node both report as a RangeError with this message. */
function stackExhausted(error: unknown): boolean {
  return error instanceof RangeError && error.message.startsWith('Maximum call stack size exceeded')
}

/**
 * The HTTP facts one file states, or `'too-deep'` when the compiler exhausts the call stack answering about it.
 * To name what a member call such as `host.send(url)` calls, the compiler infers the type of `host`, and in
 * JavaScript that means inferring a function's return type from its body, which calls the next function. A
 * large generated bundle nests those inferences deeper than the stack allows.
 */
export async function javaScriptHttpFacts(
  source: JavaScriptSource,
  evidence: FileEvidence,
): Promise<HttpFacts | 'too-deep'> {
  const context = fileContext(source, evidence)
  try {
    return await statedFacts(context, source, evidence)
  } catch (error) {
    // Any other error is a defect and stays visible.
    if (!stackExhausted(error)) throw error
    // The caller discards this reactor before scanning another file.
    return 'too-deep'
  }
}
