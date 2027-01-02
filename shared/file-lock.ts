import { AsyncLocalStorage } from "node:async_hooks";
import { lstatSync, rmdirSync, type Stats, utimesSync } from "node:fs";
import { lstat, mkdir, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export const DEFAULT_FILE_LOCK_STALE_MS = 10_000;
const MIN_STALE_MS = 2_000;
const MIN_HEARTBEAT_MS = 1_000;
const MAX_HEARTBEAT_MS = 5_000;

export interface FileLockOptions {
	signal?: AbortSignal;
	staleMs?: number;
	retries?: number;
	retryDelayMs?: number;
	maxRetryDelayMs?: number;
	randomizeRetry?: boolean;
	/** Verify this existing path before taking the lock so moved or deleted targets fail with ENOENT. */
	requireTarget?: string;
	onCompromised?: (error: Error) => void;
}

interface ActiveLock {
	signal?: AbortSignal;
	lockPath: string;
	owner: Stats;
	lastUpdate: number;
	released: boolean;
	timer: ReturnType<typeof setTimeout> | null;
	compromisedError: Error | null;
	onLost?: (error: Error) => void;
	onCompromised?: (error: Error) => void;
}

const activeLocks = new Map<string, ActiveLock>();
const heldLocks = new AsyncLocalStorage<ActiveLock[]>();

// Check ownership again at publication and cleanup, including the window between heartbeats.
function stillOwned(entry: ActiveLock): boolean {
	try {
		const info = lstatSync(entry.lockPath);
		const owner = entry.owner;
		return info.isDirectory() && info.dev === owner.dev && info.ino === owner.ino && info.mtimeMs === owner.mtimeMs;
	} catch {
		return false;
	}
}

function checkOwnership(entry: ActiveLock): void {
	if (entry.compromisedError) throw entry.compromisedError;
	if (entry.released || !stillOwned(entry)) {
		const error = codedError(`Lock file was lost: ${entry.lockPath}`, "ECOMPROMISED");
		markCompromised(entry, error);
		throw error;
	}
}

/** Throw ECOMPROMISED if any lock held by the current async flow was lost. */
export function assertActiveLocksHeld(): void {
	for (const entry of heldLocks.getStore() ?? []) {
		entry.signal?.throwIfAborted();
		checkOwnership(entry);
	}
}

export function ownsFileLock(path: string) {
	return heldLocks.getStore()?.some((entry) => entry.lockPath === resolve(path) && !entry.released) ?? false;
}

function codedError(message: string, code: "ELOCKED" | "ECOMPROMISED", cause?: unknown): Error {
	const error = cause === undefined ? new Error(message) : new Error(message, { cause });
	return Object.assign(error, { code });
}

function clampStaleMs(staleMs = DEFAULT_FILE_LOCK_STALE_MS): number {
	return Math.max(staleMs, MIN_STALE_MS);
}

function releaseAllActiveLocksSync(): void {
	for (const entry of activeLocks.values()) {
		if (entry.timer) clearTimeout(entry.timer);
		entry.released = true;
		if (entry.compromisedError || !stillOwned(entry)) continue;
		try {
			rmdirSync(entry.lockPath);
		} catch {
			// Best-effort cleanup on process exit.
		}
	}
	activeLocks.clear();
}

function trackLock(entry: ActiveLock): void {
	const wasEmpty = activeLocks.size === 0;
	activeLocks.set(entry.lockPath, entry);
	if (wasEmpty) process.on("exit", releaseAllActiveLocksSync);
}

function untrackLock(entry: ActiveLock): void {
	if (activeLocks.get(entry.lockPath) === entry) {
		activeLocks.delete(entry.lockPath);
	}
	if (activeLocks.size === 0) process.off("exit", releaseAllActiveLocksSync);
}

function markCompromised(entry: ActiveLock, error: Error): void {
	if (entry.released) return;
	entry.released = true;
	if (entry.timer) {
		clearTimeout(entry.timer);
		entry.timer = null;
	}
	entry.compromisedError = error;
	untrackLock(entry);
	entry.onLost?.(error);
	entry.onCompromised?.(error);
}

function scheduleHeartbeat(entry: ActiveLock, staleMs: number): void {
	if (entry.released) return;
	const intervalMs = Math.max(Math.min(Math.floor(staleMs / 2), MAX_HEARTBEAT_MS), MIN_HEARTBEAT_MS);
	const timer = setTimeout(() => {
		entry.timer = null;
		refreshHeartbeat(entry, staleMs);
	}, intervalMs);
	timer.unref();
	entry.timer = timer;
}

function refreshHeartbeat(entry: ActiveLock, staleMs: number): void {
	if (entry.released) return;
	try {
		if (!stillOwned(entry) || entry.lastUpdate + staleMs < Date.now()) {
			markCompromised(entry, codedError(`Lock file was modified or expired: ${entry.lockPath}`, "ECOMPROMISED"));
			return;
		}
		const now = new Date();
		utimesSync(entry.lockPath, now, now);
		entry.owner.mtimeMs = lstatSync(entry.lockPath).mtimeMs;
		entry.lastUpdate = Date.now();
		scheduleHeartbeat(entry, staleMs);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOENT" || entry.lastUpdate + staleMs < Date.now()) {
			markCompromised(entry, codedError(`Lock file was lost: ${entry.lockPath}`, "ECOMPROMISED", error));
			return;
		}
		scheduleHeartbeat(entry, staleMs);
	}
}

function retryDelay(options: FileLockOptions): number {
	const minDelay = options.retryDelayMs ?? 10;
	const maxDelay = options.maxRetryDelayMs ?? minDelay;
	if (!options.randomizeRetry || maxDelay <= minDelay) return minDelay;
	return Math.floor(minDelay + Math.random() * (maxDelay - minDelay));
}

async function tryAcquireOnce(lockPath: string, staleMs: number, retryDenied: () => boolean): Promise<boolean> {
	let recoveredStale = false;
	let retriedMissing = false;
	while (true) {
		try {
			await mkdir(lockPath);
			return true;
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;
			// A Windows directory pending deletion can deny recreation. Never infer ownership
			// or clear a stale directory from EPERM. Spend only existing contention retries.
			if (process.platform === "win32" && code === "EPERM" && retryDenied()) return false;
			if (code !== "EEXIST") throw error;
		}
		let info: Stats;
		try {
			info = await lstat(lockPath);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT" && !retriedMissing) {
				retriedMissing = true;
				continue;
			}
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
			throw error;
		}
		if (!info.isDirectory() || info.mtimeMs >= Date.now() - staleMs || recoveredStale) return false;
		recoveredStale = true;
		try {
			const current = lstatSync(lockPath);
			if (current.ino !== info.ino || current.dev !== info.dev || current.mtimeMs !== info.mtimeMs) return false;
			rmdirSync(lockPath);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		}
	}
}

/** Returns true when a lock directory exists and is newer than `staleMs`. */
export async function isFileLockHeld(lockPath: string, staleMs = DEFAULT_FILE_LOCK_STALE_MS): Promise<boolean> {
	const effectiveStaleMs = clampStaleMs(staleMs);
	try {
		return (await stat(lockPath)).mtimeMs >= Date.now() - effectiveStaleMs;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
		throw error;
	}
}

async function acquireFileLockInternal(
	lockPath: string,
	options: FileLockOptions = {},
): Promise<{ entry: ActiveLock; release: () => Promise<void> }> {
	const canonicalLockPath = resolve(lockPath);
	const staleMs = clampStaleMs(options.staleMs);
	const retries = Math.max(options.retries ?? 0, 0);

	if (options.requireTarget !== undefined) {
		await stat(options.requireTarget);
	}
	await mkdir(dirname(canonicalLockPath), { recursive: true });

	let denials = 0;
	for (let attempt = 0; attempt <= retries; attempt++) {
		options.signal?.throwIfAborted();
		if (await tryAcquireOnce(canonicalLockPath, staleMs, () => attempt < retries && ++denials <= 3)) {
			const info = lstatSync(canonicalLockPath);
			if (!info.isDirectory()) throw codedError(`Invalid lock path: ${canonicalLockPath}`, "ECOMPROMISED");
			const entry: ActiveLock = {
				lockPath: canonicalLockPath,
				signal: options.signal,
				owner: info,
				lastUpdate: Date.now(),
				released: false,
				timer: null,
				compromisedError: null,
				onCompromised: options.onCompromised,
			};
			trackLock(entry);
			scheduleHeartbeat(entry, staleMs);

			const release = async () => {
				if (entry.compromisedError) throw entry.compromisedError;
				if (entry.released) return;
				checkOwnership(entry);
				entry.released = true;
				if (entry.timer) {
					clearTimeout(entry.timer);
					entry.timer = null;
				}
				untrackLock(entry);
				rmdirSync(entry.lockPath);
			};
			return { entry, release };
		}
		if (attempt < retries) {
			await Bun.sleep(retryDelay(options));
		}
	}

	throw codedError(`Lock file is already held: ${canonicalLockPath}`, "ELOCKED");
}

/** Acquire an exclusive directory lock without installing any global signal handlers. */
export async function acquireFileLock(lockPath: string, options: FileLockOptions = {}): Promise<() => Promise<void>> {
	return (await acquireFileLockInternal(lockPath, options)).release;
}

export async function withFileLock<T>(lockPath: string, options: FileLockOptions, fn: () => Promise<T>): Promise<T> {
	const { entry, release } = await acquireFileLockInternal(lockPath, options);
	const compromised = new Promise<never>((_resolve, reject) => {
		entry.onLost = reject;
	});
	const parent = heldLocks.getStore() ?? [];
	const operation = heldLocks.run([...parent, entry], async () => await fn());
	try {
		const result = await Promise.race([operation, compromised]);
		entry.onLost = undefined;
		await release();
		return result;
	} catch (error) {
		entry.onLost = undefined;
		operation.catch(() => {});
		try {
			await release();
		} catch {
			// Preserve the original operation or compromise error if lock cleanup also fails.
		}
		throw error;
	}
}

export async function withOrderedLocks<T, K>(
	items: readonly K[],
	lockItem: (item: K, next: () => Promise<T>) => Promise<T>,
	fn: () => Promise<T>,
): Promise<T> {
	const acquire = (index: number): Promise<T> => {
		const item = items[index];
		if (item === undefined) return fn();
		return lockItem(item, () => acquire(index + 1));
	};
	return acquire(0);
}
