import { basename, resolve } from "node:path";
import type { Command } from "commander";
import { migrateLayout, recoverLayout } from "../../../infrastructure/storage/layout.ts";
import { resolveRuntimeCwd } from "../../../infrastructure/system/runtime-cwd.ts";
import {
	changeRegistration,
	createExternal,
	createGroup,
	discoverAndRegister,
	discoverRepositories,
	moveMember,
	registerProject,
	renameScope,
	restoreLocal,
} from "../services/external.ts";

export function registerExternalCommands(group: Command, workspace: () => Promise<string>) {
	const absolute = async (path: string) => resolve((await resolveRuntimeCwd()).cwd, path);
	group
		.command("migrate-layout <storage>")
		.description("preview v1 to v2 storage, then apply the verified revision")
		.option("--apply")
		.option("--expected <digest>")
		.action(async (path, options) => {
			console.log(JSON.stringify(await migrateLayout(await absolute(path), options.apply, options.expected)));
		});
	group
		.command("recover-layout <storage>")
		.description("roll back interrupted moves or finish committed publication")
		.action(async (path) => {
			console.log(await recoverLayout(await absolute(path)));
		});
	group
		.command("discover <directory>")
		.description("find local Git checkouts without following directory links")
		.option("--register", "register new checkouts in the current external workspace")
		.action(async (path, options) => {
			const folder = await absolute(path);
			const results = options.register
				? await discoverAndRegister(await workspace(), folder)
				: await discoverRepositories(folder);
			for (const result of results) console.log(result);
		});
	group
		.command("group <kind> <name> <members...>")
		.description("group repository keys into a project or project keys into an organization")
		.action(async (kind, name, members) => {
			console.log(await createGroup(await workspace(), kind, name, members));
		});
	group
		.command("move <key> <parent>")
		.description("change membership, using . to return to the workspace")
		.action(async (id, parent) => moveMember(await workspace(), id, parent));
	group
		.command("rename <key> <name>")
		.description("change a display name without changing the key")
		.action(async (id, name) => renameScope(await workspace(), id, name));
	group
		.command("scopes [key]")
		.description("show scoped identities and revisions, optionally for a subtree")
		.option("--from <directory>", "resolve by checkout or data directory")
		.option("--architecture", "inspect saved architecture and dependency evidence")
		.action(async (key, options) => {
			const { scopes, describeScope, resolveScope, subtree } = await import("../services/scopes.ts");
			const entries = await scopes(await workspace());
			const target = resolveScope(
				entries,
				key ?? (options.from ? undefined : "."),
				options.from ? await absolute(options.from) : undefined,
			);
			const selected = subtree(entries, target);
			const result = options.architecture
				? await (await import("../../architecture/services/scope-map.ts")).scopeMap(selected)
				: selected.map(describeScope);
			console.log(JSON.stringify(result, null, 2));
		});
	for (const grouped of [true, false]) {
		group
			.command(grouped ? "create <directory> <repositories...>" : "external <directory> [repositories...]")
			.description(
				grouped
					? "create an external workspace with one project and its checkouts"
					: "create an external workspace outside Git, optionally with checkouts",
			)
			.option("--name <name>", grouped ? "project name" : "workspace title")
			.option("--architecture", "initialize empty OKF maps")
			.option("--import-local", "verify and copy the selected repositories’ local records")
			.action(async (path: string, repos: string[], options) => {
				if (!repos.length && (options.architecture || options.importLocal))
					throw new Error("Choose a checkout for --architecture or --import-local.");
				const target = await absolute(path);
				const ids = await createExternal(
					target,
					grouped ? basename(target) : (options.name ?? basename(target)),
					await Promise.all(
						repos.map(async (source) => ({
							source: await absolute(source),
							architecture: options.architecture,
							importLocal: options.importLocal,
						})),
					),
					grouped ? (options.name ?? basename(target)) : undefined,
				);
				console.log(target, ids.join(" "));
			});
	}
	group
		.command("register <repository>")
		.description("attach a checkout to external storage")
		.option("--id <key>", "stable lowercase project key")
		.option("--name <name>", "display name")
		.option("--prefix <prefix>", "task prefix")
		.option("--architecture", "initialize an empty OKF map")
		.option("--import-local", "copy and verify existing local records and architecture")
		.action(async (path, options) => {
			console.log((await registerProject(await workspace(), { ...options, source: await absolute(path) })).join(" "));
		});
	for (const action of ["detach", "restore"] as const) {
		group
			.command(action + " <id>")
			.description(action + " a registration without deleting data")
			.action(async (id) => changeRegistration(await workspace(), id, action));
	}
	group
		.command("relocate <id> <repository>")
		.description("explicitly rebind a project to a moved checkout")
		.action(async (id, path) => changeRegistration(await workspace(), id, "relocate", await absolute(path)));
	group
		.command("local-copy <id> <directory>")
		.description("preview a verified copy to a new folder or the bound checkout")
		.option("--apply", "authorize writing the copy to the destination and retain the original")
		.action(async (id, path, options) => {
			console.log(
				JSON.stringify(await restoreLocal(await workspace(), id, await absolute(path), Boolean(options.apply))),
			);
		});
}
