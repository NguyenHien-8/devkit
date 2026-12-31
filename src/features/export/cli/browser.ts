import { resolve } from "node:path";
import { stdin as input } from "node:process";
import { createInterface } from "node:readline/promises";
import type { Command } from "commander";
import { directory } from "../../../../shared/external-storage.ts";
import { onLauncherExit, onTerminationSignals } from "../../../app/cli/cli-parent.ts";
import { addHelpSchema } from "../../../app/cli/help-schema.ts";
import { hasInteractiveTTY, reportCommandFailure } from "../../../app/cli/options.ts";
import { requireProjectOrSuperprojectRoot, requireProjectRoot, requireRuntimeCwd } from "../../../app/cli/project.ts";
import { Core } from "../../../app/index.ts";
import { type DevKitContext, findDevKitContext } from "../../../infrastructure/storage/find-devkit-root.ts";
import { readWorkspaceProjects } from "../../../infrastructure/storage/workspace.ts";
import { rememberOpenedRoot } from "../../../infrastructure/system/preferences.ts";
import { REMOTE_ACCESS_WARNING } from "../../../shared/browser-host.ts";
import { printTaskIntegrityWarnings } from "../../tasks/cli/task.ts";
import type { BrowserExportSections } from "../services/browser-export.ts";
export function registerBrowserCommands(program: Command, version: string) {
	/** Serves the workspace or project the command starts in, or Projects in an uninitialized folder. */
	async function resolveBrowserTarget(context: DevKitContext | null) {
		const targetProject: string | undefined = program.opts().project;
		if (context?.kind === "workspace") {
			return { root: context.root, file: context.file, projects: await readWorkspaceProjects(context.root) };
		}
		if (context?.kind === "project") {
			return context.root;
		}
		if (targetProject) {
			return requireProjectRoot();
		}
		return requireRuntimeCwd();
	}

	const browserCmd = program
		.command("browser")
		.description("open the web interface with built-in architecture (default host 127.0.0.1, Ctrl+C to stop)")
		.option("-p, --port <port>", "port to run server on (0 uses any free port)")
		.option(
			"--host <hostname>",
			"listening hostname or IP for this run. DANGER: remote access is unauthenticated; see warning below",
		)
		.option("--setup <directory>", "open Projects on loopback and allow checkouts below this directory")
		.option("--storage-parent <directory>", "allow Projects to open or create external workspaces here")
		.option("--no-scan", "open Architecture without scanners, source watching or plugin management")
		.option(
			"--theme-file <path>",
			"load a .theme.json file for this Browser session (repeatable)",
			(path: string, files: string[]) => [...files, path],
			[] as string[],
		)
		.option("--no-open", "don't automatically open browser")
		.option("--non-interactive", "automatically use next free port without asking")
		.addHelpText(
			"after",
			"\nOpen Projects to initialize this folder or switch projects.\nOpen Architecture to set up a map or run devkit architecture --help.\n",
		)
		.addHelpText("after", `\n${"=".repeat(72)}\n${REMOTE_ACCESS_WARNING}\n${"=".repeat(72)}\n`)
		.action(async (options) => {
			let disposeSignals: (() => void) | undefined;
			let disposeLauncher: (() => void) | undefined;
			try {
				const { DevKitServer, findNextAvailablePort, isPortAvailable, resolveBrowserHost } = await import(
					"../../../app/api/index.ts"
				);
				if (Boolean(options.setup) !== Boolean(options.storageParent))
					throw new Error("Provide both --setup and --storage-parent.");
				const cwd = await requireRuntimeCwd();
				const setup = options.setup
					? { sources: directory(resolve(cwd, options.setup)), storage: directory(resolve(cwd, options.storageParent)) }
					: undefined;
				const target = setup?.storage ?? (await resolveBrowserTarget(await findDevKitContext(cwd)));
				const server = new DevKitServer(target, setup, {
					scan: options.scan,
					themeFiles: options.themeFile.map((file: string) => resolve(cwd, file)),
				});
				const core = server.standaloneProject?.core;
				const config = setup ? undefined : await core?.fs.loadConfig();
				const defaultPort = config?.defaultPort ?? 6420;
				const host = await resolveBrowserHost(options.host ?? config?.browserHostname);

				let port = Number.parseInt(options.port || defaultPort.toString(), 10);
				// With port 0 the system picks a free port. A saved port must keep the same address, so only --port accepts 0.
				const lowestPort = options.port ? 0 : 1;
				if (Number.isNaN(port) || port < lowestPort || port > 65535) {
					console.error("Invalid port number. Must be between 1 and 65535, or --port 0 for any free port.");
					process.exit(1);
				}

				// Pre-check port availability and offer interactive retry
				if (port !== 0 && !(await isPortAvailable(port, host.address))) {
					const nextPort = await findNextAvailablePort(port + 1, 65535, host.address);
					if (nextPort === null) {
						console.error(`No available port found after ${port}. Use --port to specify an available port.`);
						process.exit(1);
					}

					const shouldPromptForPort = !options.nonInteractive && hasInteractiveTTY;
					if (!shouldPromptForPort) {
						console.log(`⚠️  Port ${port} is already in use. Using port ${nextPort} instead.`);
						port = nextPort;
					} else {
						const rl = createInterface({ input, output: process.stdout });
						const answer = (
							await rl.question(
								`\n⚠️  Port ${port} is already in use.\n💡 Port ${nextPort} is available. Start on port ${nextPort}? [Y/n] `,
							)
						)
							.trim()
							.toLowerCase();
						rl.close();
						if (answer === "" || answer === "y") {
							port = nextPort;
						} else {
							console.log("Aborted.");
							process.exit(0);
						}
					}
				}

				// The server can already be serving requests while start() waits for the browser opener.
				let shuttingDown = false;
				const shutdown = async (signal?: string) => {
					if (shuttingDown) return;
					shuttingDown = true;
					const reason = signal ? `Received ${signal}` : "Launcher exited";
					console.log(`\n${reason}. Shutting down server...`);
					try {
						const stopPromise = server.stop();
						const timeout = new Promise<void>((resolve) => setTimeout(resolve, 1500));
						await Promise.race([stopPromise, timeout]);
					} finally {
						disposeLauncher?.();
						process.exit(0);
					}
				};

				disposeSignals = onTerminationSignals((signal) => void shutdown(signal), { allowSecondInterrupt: true });
				disposeLauncher = onLauncherExit(() => void shutdown());

				if (!shuttingDown) {
					await server.start(port, options.open !== false, host);
					if (!setup && (config || typeof target !== "string"))
						rememberOpenedRoot(typeof target === "string" ? target : target.root);
				}
			} catch (err) {
				disposeSignals?.();
				disposeLauncher?.();
				reportCommandFailure("Failed to start browser interface", err);
			}
		});

	addHelpSchema(browserCmd.command("export <directory>"), {
		arguments: [{ name: "directory", description: "Output directory (relative to the project root or absolute)" }],
		notes: [
			"With no section flags, exports tasks, documents, decisions, and milestones (drafts and archived records are excluded). Anyone with access to the exported static site can read the included records.",
			"Use --revision with a full Git commit for publication. Without it, a preview can include uncommitted changes from linked checkouts.",
		],
		examples: ["devkit browser export public/devkit", "devkit browser export public/devkit --tasks --milestones"],
	})
		.description("export the browser as a read-only static site")
		.option("--architecture-map <directory>", "embed a separately published map at a relative directory URL")
		.option("--revision <sha>", "publish only records from this full Git commit")
		.option("--include-project <ids...>", "publish these registered project IDs in addition to the root")
		.option("--drafts", "explicitly include active drafts")
		.option("--tasks", "include tasks and task statistics")
		.option("--docs", "include documents")
		.option("--decisions", "include decisions")
		.option("--milestones", "include milestones")
		.action(async (directory: string, options: BrowserExportSections) => {
			try {
				const { architectureMap } = options;
				if (
					architectureMap !== undefined &&
					!/^(?:\.\.?\/)*(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\/?$/.test(architectureMap)
				)
					throw new Error("--architecture-map requires a relative directory such as ../architecture/auto/");
				const sections =
					options.drafts || options.tasks || options.docs || options.decisions || options.milestones
						? options
						: { ...options, tasks: true, docs: true, decisions: true, milestones: true, architectureMap };
				if (architectureMap && !sections.tasks) throw new Error("--architecture-map requires tasks");
				const cwd = await requireProjectOrSuperprojectRoot();
				const { exportBrowserSite } = await import("../services/browser-export.ts");
				const output = resolve(cwd, directory);
				const publish = async (root: string) => {
					const core = new Core(root);
					if (!sections.revision && sections.tasks && (await printTaskIntegrityWarnings(core)))
						throw new Error("Task integrity check failed");
					await exportBrowserSite(core, output, version, sections);
				};
				if (options.revision !== undefined) {
					const { withCommittedBrowser } = await import("../services/committed-browser.ts");
					await withCommittedBrowser(cwd, options.revision, publish);
				} else await publish(cwd);
				console.log(`Exported browser to ${output}`);
			} catch (error) {
				reportCommandFailure("Failed to export browser", error);
			}
		});
}
