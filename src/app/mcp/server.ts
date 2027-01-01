import type { Readable, Writable } from "node:stream";
import type { JSONRPCMessage } from "@modelcontextprotocol/server";
import type { Command } from "commander";
import { directory } from "../../../shared/external-storage.ts";
import { resolveWorkspaceTarget } from "../../features/workspaces/cli/workspace.ts";
import { RecordChangedError } from "../../shared/revision.ts";
import type { openTools } from "./tools.ts";

const protocolVersion = "2026-07-28";
const resource = { uri: "devkit://workspace/scopes", name: "Authorized scopes", mimeType: "application/json" };
const responseLimit = 4 * 1024 * 1024;

export async function serveMcp(
	service: Awaited<ReturnType<typeof openTools>>,
	version: string,
	stdin: Readable = process.stdin,
	stdout: Writable = process.stdout,
) {
	const { McpServer, ProtocolError, isJSONRPCRequest, PROTOCOL_VERSION_META_KEY } = await import(
		"@modelcontextprotocol/server"
	);
	const { serveStdio, StdioServerTransport } = await import("@modelcontextprotocol/server/stdio");
	// serveStdio selects the protocol on opening. A later request must not change
	// revision or replace the SDK's in-flight cancellation handle for another ID.
	class DevKitStdio extends StdioServerTransport {
		readonly pending = new Map<string | number, () => void>();
		private closing = false;
		override async close() {
			this.closing = true;
			await super.close();
			this.pending.clear();
		}
		override async start() {
			const dispatch = this.onmessage;
			this.onmessage = (message) => {
				if (this.closing) return;
				if (isJSONRPCRequest(message)) {
					const { id, params } = message;
					const meta = params?._meta;
					const requested =
						meta && typeof meta === "object" && PROTOCOL_VERSION_META_KEY in meta
							? meta[PROTOCOL_VERSION_META_KEY]
							: undefined;
					const reject = (error: { code: number; message: string; data?: unknown }) => {
						void super.send({ jsonrpc: "2.0", id, error }).catch(() => this.close());
					};
					if (this.pending.has(id) || (typeof id === "string" ? id.length > 512 : !Number.isSafeInteger(id)))
						return reject({ code: -32600, message: "Invalid or duplicate request ID." });
					if (typeof requested === "string" && requested !== protocolVersion)
						return reject({
							code: -32022,
							message: "Unsupported protocol version",
							data: { requested, supported: [protocolVersion] },
						});
					if (this.pending.size >= 64) return reject({ code: -32000, message: "Too many active requests." });
					const release = () => {
						if (this.pending.get(id) === release) this.pending.delete(id);
					};
					this.pending.set(id, release);
				}
				dispatch?.(message);
			};
			await super.start();
		}
		override send(message: JSONRPCMessage) {
			if (!("method" in message) && "id" in message && message.id !== undefined && message.id !== null) {
				this.pending.get(message.id)?.();
				if (Buffer.byteLength(JSON.stringify(message)) > responseLimit)
					return super.send({
						jsonrpc: "2.0",
						id: message.id,
						error: { code: -32603, message: "Response too large. Narrow the query." },
					});
			}
			return super.send(message);
		}
	}

	async function guarded<T>(signal: AbortSignal, run: () => Promise<T>) {
		try {
			signal.throwIfAborted();
			const result = await run();
			signal.throwIfAborted();
			return result;
		} catch (error) {
			if (error instanceof ProtocolError) throw error;
			throw new ProtocolError(-32603, "Request failed.");
		}
	}
	function createServer() {
		const app = new McpServer({ name: "devkit", version }, { capabilities: { tools: {}, resources: {} } });
		// Use the domain's grant-specific JSON schemas and live resource cursor.
		const { server } = app;
		// The SDK suppresses a cancelled response. Keep the slot through actual
		// settlement, including validation failures and cancellation during dispatch.
		for (const method of [
			"server/discover",
			"initialize",
			"ping",
			"tools/list",
			"tools/call",
			"resources/list",
			"resources/templates/list",
			"resources/read",
		]) {
			server.use(method, async (request, context, next) => {
				const release = transport.pending.get(request.id);
				const { signal } = context.mcpReq;
				try {
					signal.throwIfAborted();
					return await next(request, context);
				} finally {
					if (release) {
						if (signal.aborted) release();
						else signal.addEventListener("abort", release, { once: true });
					}
				}
			});
		}
		server.setRequestHandler("tools/list", (_request, { mcpReq: { signal } }) =>
			guarded(signal, async () => ({ tools: await service.listTools() })),
		);
		server.setRequestHandler("resources/templates/list", () => ({ resourceTemplates: [] }));
		server.setRequestHandler("resources/list", ({ params }, { mcpReq: { signal } }) =>
			guarded(signal, async () => {
				const cursor = params?.cursor ?? "0";
				if (!/^\d{1,7}$/.test(cursor)) throw new ProtocolError(-32602, "Invalid cursor.");
				const start = Number(cursor);
				const items = [
					resource,
					...(await service.resources()).map(({ uri, name, mimeType }) => ({ uri, name, mimeType })),
				];
				return {
					resources: items.slice(start, start + 50),
					nextCursor: items.length > start + 50 ? String(start + 50) : undefined,
				};
			}),
		);
		server.setRequestHandler("resources/read", ({ params: { uri } }, { mcpReq: { signal } }) =>
			guarded(signal, async () => {
				const data =
					uri === resource.uri ? await service.call("scopes", {}, signal) : await service.readResource(uri, signal);
				return { contents: [{ uri, mimeType: resource.mimeType, text: JSON.stringify(data) }] };
			}),
		);
		server.setRequestHandler("tools/call", ({ params }, { mcpReq: { signal } }) =>
			guarded(signal, async () => {
				try {
					const result = await service.call(params.name, params.arguments ?? {}, signal);
					const data =
						"task" in result && Buffer.byteLength(JSON.stringify(result)) > responseLimit / 4
							? { scope: result.scope, saved: true, task: { id: result.task.id, revision: result.task.revision } }
							: result;
					return server.projectCallToolResult({ content: [], structuredContent: data }, undefined);
				} catch (error) {
					if (error instanceof ProtocolError) throw error;
					const text =
						error instanceof RecordChangedError
							? "Record or scope changed. Read again."
							: "Operation refused. Check the selected scope and record.";
					return { isError: true, content: [{ type: "text" as const, text }] };
				}
			}),
		);
		return app;
	}
	const transport = new DevKitStdio(stdin, stdout, { maxBufferSize: 1024 * 1024 });
	return serveStdio(createServer, { transport, legacy: "reject", maxSubscriptions: 0 });
}

export function registerMcp(program: Command, version: string) {
	program
		.command("mcp")
		.description("serve DevKit over local MCP stdio, read-only by default")
		.option("--workspace <directory>", "trusted workspace or standalone project root")
		.option("--scope <key>", "restrict access to one scope and its descendants", ".")
		.option("--allow-planning", "extend exact external grants to confirmed planning writes")
		.option("--allow-task-management", "extend exact write grants to confirmed task management")
		.option("--allow-write <keys...>", "allow confirmed task writes at these exact external keys")
		.action(async (options) => {
			if (program.opts().project !== undefined) throw new Error("Use mcp --scope to restrict the grant.");
			const globalRoot = program.opts().workspaceRoot;
			if (globalRoot !== undefined && options.workspace !== undefined) throw new Error("Choose one workspace root.");
			const root = directory(options.workspace ?? globalRoot ?? (await resolveWorkspaceTarget()));
			const { openTools } = await import("./tools.ts");
			const handle = await serveMcp(
				await openTools(
					root,
					options.scope,
					options.allowWrite ?? [],
					options.allowTaskManagement,
					options.allowPlanning,
				),
				version,
			);
			const stop = () => {
				void handle.close();
			};
			for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(signal, stop);
		});
}
