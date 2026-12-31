import { createInterface } from "node:readline";
import type { Command } from "commander";
import { directory } from "../../../shared/external-storage.ts";
import { resolveWorkspaceTarget } from "../../features/workspaces/cli/workspace.ts";
import { RecordChangedError } from "../../shared/revision.ts";
import { object, openTools, RequestError } from "./tools.ts";

const versions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const resource = { uri: "devkit://workspace/scopes", name: "Authorized scopes", mimeType: "application/json" };
type Id = number | string;
function validId(id: unknown): id is Id {
	return typeof id === "string" || Number.isSafeInteger(id);
}

async function serve(service: Awaited<ReturnType<typeof openTools>>, version: string) {
	const active = new Map<Id, AbortController>();
	let state: "new" | "starting" | "ready" = "new";
	function send(id: Id | null, reply: object) {
		process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, ...reply }) + "\n");
	}
	async function readResource(uri: unknown, signal: AbortSignal) {
		const item = uri === resource.uri ? resource : (await service.resources()).find((entry) => entry.uri === uri);
		if (!item) throw new RequestError(-32002, "Unknown resource.");
		const data =
			"scope" in item
				? await service.call("records", { scope: item.scope }, signal)
				: await service.call("scopes", {}, signal);
		return { contents: [{ uri: item.uri, mimeType: item.mimeType, text: JSON.stringify(data) }] };
	}
	async function request(method: string, params: Record<string, unknown>, signal: AbortSignal) {
		if (method === "ping") return {};
		if (method === "initialize" && state === "new") {
			const requested = params.protocolVersion;
			if (typeof requested !== "string" || !object(params.capabilities) || !object(params.clientInfo))
				throw new RequestError(-32602, "Invalid initialize parameters.");
			state = "starting";
			return {
				protocolVersion: versions.includes(requested) ? requested : versions[0],
				serverInfo: { name: "devkit", version },
				capabilities: { tools: {}, resources: {} },
			};
		}
		if (state !== "ready") throw new RequestError(-32002, "Initialize the connection first.");
		switch (method) {
			case "tools/list":
				return { tools: service.tools };
			case "resources/list":
				return {
					resources: [
						resource,
						...(await service.resources()).map(({ uri, name, mimeType }) => ({ uri, name, mimeType })),
					],
				};
			case "resources/templates/list":
				return { resourceTemplates: [] };
			case "resources/read": {
				return readResource(params.uri, signal);
			}
			case "tools/call": {
				try {
					const result = await service.call(
						params.name,
						params.arguments === undefined ? {} : params.arguments,
						signal,
					);
					return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
				} catch (error) {
					if (error instanceof RequestError) throw error;
					const message =
						error instanceof RecordChangedError
							? "Record or scope changed. Read again."
							: "Operation refused. Check the selected scope and record.";
					return { isError: true, content: [{ type: "text", text: message }] };
				}
			}
			default:
				throw new RequestError(-32601, "Method not found.");
		}
	}
	async function receive(line: string) {
		let msg: unknown;
		try {
			msg = JSON.parse(line);
		} catch {
			return send(null, { error: { code: -32700, message: "Parse error." } });
		}
		if (!object(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string" || ("id" in msg && !validId(msg.id))) {
			return send(null, { error: { code: -32600, message: "Invalid request." } });
		}
		const { id, method, params = {} } = msg;
		if (!validId(id)) {
			if (method === "notifications/initialized" && state === "starting") state = "ready";
			if (method === "notifications/cancelled" && object(params) && validId(params.requestId))
				active.get(params.requestId)?.abort();
			return;
		}
		if (active.has(id) || !object(params))
			return send(id, { error: { code: -32602, message: "Invalid parameters or duplicate request ID." } });
		const control = new AbortController();
		active.set(id, control);
		try {
			const result = await request(method, params, control.signal);
			if (!control.signal.aborted) send(id, { result });
		} catch (error) {
			const { code, message } = error instanceof RequestError ? error : new RequestError(-32603, "Request failed.");
			if (!control.signal.aborted) send(id, { error: { code, message } });
		} finally {
			active.delete(id);
		}
	}
	const input = createInterface({ input: process.stdin, crlfDelay: Number.POSITIVE_INFINITY });
	const pending = new Set<Promise<void>>();
	for await (const line of input) {
		if (pending.size >= 64) await Promise.race(pending);
		const work = receive(line).finally(() => pending.delete(work));
		pending.add(work);
	}
	await Promise.all(pending);
}

export function registerMcp(program: Command, version: string) {
	program
		.command("mcp")
		.description("serve DevKit over local MCP stdio, read-only by default")
		.option("--workspace <directory>", "trusted workspace or standalone project root")
		.option("--scope <key>", "restrict access to one scope and its descendants", ".")
		.option("--allow-write <keys...>", "allow confirmed task writes at these exact external keys")
		.action(async (options) => {
			if (program.opts().project !== undefined) throw new Error("Use mcp --scope to restrict the grant.");
			const globalRoot = program.opts().workspaceRoot;
			if (globalRoot !== undefined && options.workspace !== undefined) throw new Error("Choose one workspace root.");
			const root = directory(options.workspace ?? globalRoot ?? (await resolveWorkspaceTarget()));
			await serve(await openTools(root, options.scope, options.allowWrite ?? []), version);
		});
}
