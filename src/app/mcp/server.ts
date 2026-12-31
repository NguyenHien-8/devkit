import type { JSONRPCMessage } from "@modelcontextprotocol/server";
import type { Command } from "commander";
import { directory } from "../../../shared/external-storage.ts";
import { resolveWorkspaceTarget } from "../../features/workspaces/cli/workspace.ts";
import { RecordChangedError } from "../../shared/revision.ts";
import type { openTools } from "./tools.ts";

const protocolVersion = "2026-07-28";
const resource = { uri: "devkit://workspace/scopes", name: "Authorized scopes", mimeType: "application/json" };
const responseLimit = 4 * 1024 * 1024;

async function serve(service: Awaited<ReturnType<typeof openTools>>, version: string) {
	const { McpServer, ProtocolError, isJSONRPCRequest, isJSONRPCNotification, PROTOCOL_VERSION_META_KEY } = await import(
		"@modelcontextprotocol/server"
	);
	const { serveStdio, StdioServerTransport } = await import("@modelcontextprotocol/server/stdio");
	// serveStdio selects the protocol on opening. A later request must not change
	// revision or replace the SDK's in-flight cancellation handle for another ID.
	class DevKitStdio extends StdioServerTransport {
		private readonly pending = new Set<string | number>();
		override async start() {
			const dispatch = this.onmessage;
			this.onmessage = (message) => {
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
					this.pending.add(id);
				} else if (isJSONRPCNotification(message) && message.method === "notifications/cancelled") {
					const id = message.params?.requestId;
					if (typeof id === "string" || typeof id === "number") this.pending.delete(id);
				}
				dispatch?.(message);
			};
			await super.start();
		}
		override send(message: JSONRPCMessage) {
			if ("id" in message && message.id !== undefined && message.id !== null) {
				this.pending.delete(message.id);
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
		server.setRequestHandler("tools/list", () => ({ tools: service.tools }));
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
				const item = uri === resource.uri ? resource : (await service.resources()).find((entry) => entry.uri === uri);
				if (!item) throw new ProtocolError(-32002, "Unknown resource.");
				const data =
					"scope" in item
						? await service.call("records", { scope: item.scope }, signal)
						: await service.call("scopes", {}, signal);
				return { contents: [{ uri, mimeType: item.mimeType, text: JSON.stringify(data) }] };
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
	const transport = new DevKitStdio(process.stdin, process.stdout, { maxBufferSize: 1024 * 1024 });
	const handle = serveStdio(createServer, { transport, legacy: "reject", maxSubscriptions: 0 });
	const stop = () => {
		void handle.close();
	};
	for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(signal, stop);
}

export function registerMcp(program: Command, version: string) {
	program
		.command("mcp")
		.description("serve DevKit over local MCP stdio, read-only by default")
		.option("--workspace <directory>", "trusted workspace or standalone project root")
		.option("--scope <key>", "restrict access to one scope and its descendants", ".")
		.option("--allow-task-management", "extend exact write grants to confirmed task management")
		.option("--allow-write <keys...>", "allow confirmed task writes at these exact external keys")
		.action(async (options) => {
			if (program.opts().project !== undefined) throw new Error("Use mcp --scope to restrict the grant.");
			const globalRoot = program.opts().workspaceRoot;
			if (globalRoot !== undefined && options.workspace !== undefined) throw new Error("Choose one workspace root.");
			const root = directory(options.workspace ?? globalRoot ?? (await resolveWorkspaceTarget()));
			const { openTools } = await import("./tools.ts");
			await serve(await openTools(root, options.scope, options.allowWrite ?? [], options.allowTaskManagement), version);
		});
}
