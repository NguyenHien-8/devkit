import { type FSWatcher, watch } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";

interface WatchScope {
	current(): boolean;
	enqueue(action: () => Promise<void>): Promise<void>;
}
export interface WatchHandle {
	stop(): void;
}

export function attachWatcherErrorHandler(watcher: FSWatcher, context: string): void {
	watcher.on("error", (error) => {
		if (process.env.DEBUG) {
			console.warn(`Watcher error (${context})`, error);
		}
	});
}

export function normalizeFilename(value: string | Buffer | null | undefined): string | null {
	if (typeof value === "string") {
		return value;
	}
	if (value instanceof Buffer) {
		return value.toString();
	}
	return null;
}

export async function createDirectoryWatcher(
	rootDir: string,
	scope: WatchScope,
	handler: (eventType: string, absolutePath: string, relativePath: string | null) => Promise<void> | void,
): Promise<WatchHandle> {
	try {
		const watcher = watch(rootDir, { recursive: true }, (eventType, filename) => {
			const relativePath = normalizeFilename(filename);
			const absolutePath = relativePath ? join(rootDir, relativePath) : rootDir;

			scope.enqueue(async () => {
				await handler(eventType, absolutePath, relativePath);
			});
		});
		attachWatcherErrorHandler(watcher, `dir:${rootDir}`);

		return {
			stop() {
				watcher.close();
			},
		};
	} catch (error) {
		if (isRecursiveUnsupported(error)) {
			return createManualRecursiveWatcher(rootDir, scope, handler);
		}
		throw error;
	}
}

function isRecursiveUnsupported(error: unknown): boolean {
	if (!error || typeof error !== "object") {
		return false;
	}
	const maybeError = error as { code?: string; message?: string };
	if (maybeError.code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM") {
		return true;
	}
	return (
		typeof maybeError.message === "string" &&
		maybeError.message.toLowerCase().includes("recursive") &&
		maybeError.message.toLowerCase().includes("not supported")
	);
}

async function createManualRecursiveWatcher(
	rootDir: string,
	scope: WatchScope,
	handler: (eventType: string, absolutePath: string, relativePath: string | null) => Promise<void> | void,
): Promise<WatchHandle> {
	const watchers = new Map<string, FSWatcher>();
	let disposed = false;

	const removeSubtreeWatchers = (baseDir: string) => {
		const prefix = baseDir.endsWith(sep) ? baseDir : `${baseDir}${sep}`;
		for (const path of [...watchers.keys()]) {
			if (path === baseDir || path.startsWith(prefix)) {
				watchers.get(path)?.close();
				watchers.delete(path);
			}
		}
	};

	const addWatcher = async (dir: string): Promise<void> => {
		if (disposed || !scope.current() || watchers.has(dir)) {
			return;
		}

		const watcher = watch(dir, { recursive: false }, (eventType, filename) => {
			if (disposed) {
				return;
			}
			const relativePath = normalizeFilename(filename);
			const absolutePath = relativePath ? join(dir, relativePath) : dir;
			const normalizedRelative = relativePath ? relative(rootDir, absolutePath) : null;

			scope.enqueue(async () => {
				await handler(eventType, absolutePath, normalizedRelative);
				if (!scope.current()) return;

				if (eventType === "rename" && relativePath) {
					try {
						const stats = await stat(absolutePath);
						if (!scope.current()) return;
						if (stats.isDirectory()) {
							await addWatcher(absolutePath);
						}
					} catch {
						removeSubtreeWatchers(absolutePath);
					}
				}
			});
		});
		attachWatcherErrorHandler(watcher, `manual:${dir}`);
		if (disposed || !scope.current()) {
			watcher.close();
			return;
		}

		watchers.set(dir, watcher);

		try {
			const entries = await readdir(dir, { withFileTypes: true });
			if (disposed || !scope.current()) return;
			for (const entry of entries) {
				if (disposed || !scope.current()) return;
				const entryPath = join(dir, entry.name);
				if (entry.isDirectory()) {
					await addWatcher(entryPath);
					continue;
				}

				if (entry.isFile()) {
					scope.enqueue(async () => {
						await handler("change", entryPath, relative(rootDir, entryPath));
					});
				}
			}
		} catch {
			// Ignore transient directory enumeration issues
		}
	};

	await addWatcher(rootDir);

	return {
		stop() {
			disposed = true;
			for (const watcher of watchers.values()) {
				watcher.close();
			}
			watchers.clear();
		},
	};
}
