import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { chmod, mkdtemp, open, readdir, rename, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { Core } from "../../src/app/devkit.ts";
import type { Task } from "../../src/features/tasks/types/tasks.ts";
import { CREATE_LOCK_ERROR_MESSAGE } from "../../src/infrastructure/storage/record-locks.ts";
import {
	captureReplacement,
	replaceRecordFile,
	retryBlockedReplacement,
} from "../../src/infrastructure/storage/replace-record.ts";
import { RecordChangedError } from "../../src/shared/revision.ts";
import { initializeTestProject } from "../support/test-utils.ts";

// A reader can permit normal reads and writes yet temporarily block DELETE access.
async function denyDelete(path: string) {
	const { dlopen } = await import("bun:ffi");
	const kernel = dlopen("kernel32.dll", {
		CreateFileW: { args: ["ptr", "u32", "u32", "ptr", "u32", "u32", "ptr"], returns: "u64" },
		CloseHandle: { args: ["u64"], returns: "i32" },
	});
	const handle = kernel.symbols.CreateFileW(Buffer.from(`${path}\0`, "utf16le"), 0x80000000, 3, null, 3, 0, null);
	if (handle === 0xffffffffffffffffn) {
		kernel.close();
		throw new Error("Failed to open blocking reader");
	}
	let held = true;
	return () => {
		if (!held) return;
		held = false;
		kernel.symbols.CloseHandle(handle);
		kernel.close();
	};
}

type Deferred<T> = {
	promise: Promise<T>;
	resolve: (value: T | PromiseLike<T>) => void;
	reject: (reason?: unknown) => void;
};

function createDeferred<T>(): Deferred<T> {
	let resolve!: (value: T | PromiseLike<T>) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

describe("atomic task creation", () => {
	let testDir: string;

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "devkit-atomic-create-"));
		const core = new Core(testDir);
		await initializeTestProject(core, "Atomic Create Test", false);

		const config = await core.fs.loadConfig();
		if (config) {
			config.checkActiveBranches = false;
			await core.fs.saveConfig(config);
		}
	});

	afterEach(async () => {
		await rm(testDir, { recursive: true, force: true });
	});

	it("refuses allocation in a broken linked checkout instead of silently taking a private lock", async () => {
		await Bun.write(join(testDir, ".git"), "gitdir: ../missing-checkout-metadata\n");
		const core = new Core(testDir);
		await expect(core.createTaskFromInput({ title: "No shared lock" }, false)).rejects.toThrow("Git");
		expect(await core.fs.listTasks()).toEqual([]);
	});

	it("retries a blocked save when the checkout and files are unchanged", async () => {
		const destination = join(testDir, "record.md");
		const temp = join(testDir, "record.tmp");
		await Bun.write(destination, "old");
		await Bun.write(temp, "new");
		const verifyCheckout = await new Core(testDir).fs.checkoutGuard();
		expect(await retryBlockedReplacement(await captureReplacement(temp, destination), verifyCheckout)).toBe(true);
		expect(await Bun.file(destination).text()).toBe("new");
		expect(await Bun.file(temp).exists()).toBe(false);
	});

	it.each(["destination", "temp"])("preserves a change to %s before the first retry starts", async (changed) => {
		const destination = join(testDir, "record.md");
		const temp = join(testDir, "record.tmp");
		await Bun.write(destination, "old");
		await Bun.write(temp, "new");
		const original = await captureReplacement(temp, destination);
		await Bun.write(changed === "destination" ? destination : temp, "external edit");
		expect(await retryBlockedReplacement(original, await new Core(testDir).fs.checkoutGuard())).toBe(false);
		expect(await Bun.file(destination).text()).toBe(changed === "destination" ? "external edit" : "old");
		expect(await Bun.file(temp).text()).toBe(changed === "temp" ? "external edit" : "new");
	});

	it.each(["destination", "temp", "checkout"])(
		"does not retry a blocked save after the %s changes",
		async (changed) => {
			const destination = join(testDir, "record.md");
			const temp = join(testDir, "record.tmp");
			await Bun.write(destination, "old");
			await Bun.write(temp, "new");
			const save = retryBlockedReplacement(await captureReplacement(temp, destination), async () => {
				if (changed === "checkout") throw new Error("checkout changed");
				await Bun.write(changed === "destination" ? destination : temp, "external edit");
			});
			if (changed === "checkout") await expect(save).rejects.toThrow("checkout changed");
			else expect(await save).toBe(false);
			expect(await Bun.file(destination).text()).toBe(changed === "destination" ? "external edit" : "old");
			expect(await Bun.file(temp).text()).toBe(changed === "temp" ? "external edit" : "new");
		},
	);

	it.each([false, true])(
		"preserves an external edit after the temporary file is ready (rename: %s)",
		async (renameTask) => {
			const core = new Core(testDir);
			const { fs } = core;
			await core.createTaskFromInput({ title: "Original" }, false);
			const task = (await fs.listTasks())[0];
			if (!task?.filePath) throw new Error("Missing task");
			const path = task.filePath;
			const external = `${await Bun.file(path).text()}\nExternal edit\n`;
			const verify = await fs.checkoutGuard();
			let edited = false;
			fs.checkoutGuard = async () => async () => {
				await verify();
				if (
					!edited &&
					(await readdir(dirname(path))).some((name) => name.startsWith(".devkit-") && name.endsWith(".tmp"))
				) {
					await Bun.write(path, external);
					edited = true;
				}
			};
			await expect(
				fs.saveTask({ ...task, title: renameTask ? "Renamed" : task.title, status: "Done" }),
			).rejects.toThrow(RecordChangedError);
			expect(edited).toBe(true);
			expect(await Bun.file(path).text()).toBe(external);
			expect((await readdir(dirname(path))).filter((name) => name.endsWith(".tmp") || name.endsWith(".md"))).toEqual([
				basename(path),
			]);
		},
	);

	it.skipIf(process.platform !== "win32")(
		"replaces a record when a blocking Windows reader leaves a shared reader behind",
		async () => {
			const destination = join(testDir, "task.md");
			const temp = join(testDir, "pending.tmp");
			await Bun.write(destination, "original");
			await Bun.write(temp, "updated");
			const reader = await open(destination, "r");
			try {
				const release = await denyDelete(destination);
				let checks = 0;
				try {
					await replaceRecordFile(temp, destination, async () => {
						// First try and immediate native fallback both meet the blocker.
						if (++checks === 3) release();
					});
					expect(checks).toBeGreaterThanOrEqual(3);
					expect(await reader.readFile("utf8")).toBe("original");
					expect(await Bun.file(destination).text()).toBe("updated");
				} finally {
					release();
				}
			} finally {
				await reader.close();
			}
		},
	);

	for (const lostCheckout of [false, true]) {
		it.skipIf(process.platform !== "win32")(
			lostCheckout
				? "rolls back a Windows title move when ownership changes during contention"
				: "publishes a title change after temporary Windows contention at the new name",
			async () => {
				const writer = new Core(testDir);
				await writer.createTaskFromInput({ title: "Original" }, false);
				const task = (await writer.fs.listTasks())[0];
				if (!task?.filePath) throw new Error("Missing task");
				const before = await Bun.file(task.filePath).text();
				const dir = dirname(task.filePath);
				const verify = await writer.fs.checkoutGuard();
				let release: (() => void) | undefined;
				let checks = 0;
				writer.fs.checkoutGuard = async () => async () => {
					await verify();
					const moved = (await readdir(dir)).find((file) => file.endsWith("Updated.md"));
					if (!moved) return;
					release ??= await denyDelete(join(dir, moved));
					if (++checks === 3) {
						release();
						if (lostCheckout) throw new Error("Checkout replaced");
					}
				};
				try {
					const save = writer.fs.saveTask({ ...task, title: "Updated" });
					if (lostCheckout) {
						await expect(save).rejects.toThrow("Checkout replaced");
						expect(await Bun.file(task.filePath).text()).toBe(before);
						expect((await readdir(dir)).filter((file) => file.endsWith(".md"))).toEqual([basename(task.filePath)]);
					} else {
						await save;
						expect(checks).toBeGreaterThanOrEqual(3);
						expect((await writer.fs.listTasks()).map((t) => t.title)).toEqual(["Updated"]);
						expect(await Bun.file(task.filePath).exists()).toBe(false);
					}
					expect((await readdir(dir)).some((name) => name.endsWith(".tmp"))).toBe(false);
				} finally {
					release?.();
				}
			},
		);
	}
	// A non-executable image section gives the same last-link ACCESS_DENIED
	// as the System reader, even with FILE_SHARE_DELETE. Only map a private copy.
	for (const scenario of ["publish", "no-retry", "checkout", "read-only", "substitute"]) {
		it.skipIf(process.platform !== "win32")(
			`handles Windows last-link denial during record replacement (${scenario})`,
			async () => {
				const destination = join(testDir, "held.md");
				const temp = join(testDir, "pending.tmp");
				const original = await Bun.file(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "where.exe")).bytes();
				await Bun.write(destination, original);
				await Bun.write(temp, "updated");
				const { dlopen } = await import("bun:ffi");
				const kernel = dlopen("kernel32.dll", {
					CreateFileW: { args: ["ptr", "u32", "u32", "ptr", "u32", "u32", "ptr"], returns: "u64" },
					CreateFileMappingW: { args: ["u64", "ptr", "u32", "u32", "u32", "ptr"], returns: "u64" },
					CloseHandle: { args: ["u64"], returns: "i32" },
				});
				const { CreateFileW, CreateFileMappingW, CloseHandle } = kernel.symbols;
				const reader = await open(destination, "r");
				let section = 0n;
				let timer: ReturnType<typeof setInterval> | undefined;
				try {
					const handle = CreateFileW(Buffer.from(`${destination}\0`, "utf16le"), 0x80000000, 7, null, 3, 0, null);
					if (handle === 0xffffffffffffffffn) throw new Error("Failed to open fixture");
					try {
						// SEC_IMAGE_NO_EXECUTE | PAGE_READONLY
						section = BigInt(CreateFileMappingW(handle, null, 0x11000002, 0, 0, null));
					} finally {
						CloseHandle(handle);
					}
					if (!section) throw new Error("Failed to hold image section");
					let substitute: string | undefined;
					const release = () => {
						if (section) CloseHandle(section);
						section = 0n;
					};
					const save = replaceRecordFile(
						temp,
						destination,
						async () => {
							if ((await reader.stat()).nlink !== 2) return;
							if (scenario === "publish") {
								// Keep the blocking section open until the new file is in place.
								const observed = setInterval(() => {
									if (existsSync(temp)) return;
									clearInterval(observed);
									release();
								}, 5);
								timer = observed;
								return;
							}
							release();
							if (scenario === "no-retry") return;
							if (scenario === "checkout") throw new Error("Checkout replaced");
							if (scenario === "read-only") {
								await chmod(destination, 0o444);
								return;
							}
							const pin = (await readdir(testDir)).find((name) => name.startsWith(".devkit-"));
							if (!pin) throw new Error("Missing pin");
							substitute = join(testDir, pin);
							await unlink(substitute);
							await Bun.write(substitute, "external content");
						},
						scenario !== "no-retry",
					);
					if (scenario === "publish" || scenario === "no-retry") {
						await save;
						expect(await Bun.file(destination).text()).toBe("updated");
						expect(await Bun.file(temp).exists()).toBe(false);
					} else {
						await expect(save).rejects.toThrow(scenario === "checkout" ? "Checkout replaced" : "EPERM");
						expect(await Bun.file(destination).bytes()).toEqual(original);
						expect((await reader.stat()).nlink).toBe(1);
						if (scenario === "read-only") expect((await reader.stat()).mode & 0o200).toBe(0);
						expect(await Bun.file(temp).text()).toBe("updated");
					}
					expect(section).toBe(0n);
					expect(await reader.readFile()).toEqual(Buffer.from(original));
					if (substitute) expect(await Bun.file(substitute).text()).toBe("external content");
					expect((await readdir(testDir)).filter((file) => file.startsWith(".devkit-"))).toEqual(
						substitute ? [basename(substitute)] : [],
					);
				} finally {
					if (timer) clearInterval(timer);
					if (section) CloseHandle(section);
					kernel.close();
					await reader.close();
					if (scenario === "read-only") await chmod(destination, 0o666);
				}
			},
		);
	}

	it.skipIf(process.platform !== "win32")("handles Windows sharing contention on the temporary file", async () => {
		const temp = join(testDir, "new.tmp");
		const destination = join(testDir, "original.md");
		await Bun.write(temp, "new");
		await Bun.write(destination, "old");
		const release = await denyDelete(temp);
		let checks = 0;
		try {
			await replaceRecordFile(temp, destination, async () => {
				if (++checks === 3) release();
			});
			expect(checks).toBeGreaterThanOrEqual(3);
			expect(await Bun.file(destination).text()).toBe("new");
		} finally {
			release();
		}
	});

	it.skipIf(process.platform !== "win32")(
		"refuses a persistent Windows sharing denial without altering either file",
		async () => {
			const destination = join(testDir, "locked.md");
			const temp = join(testDir, "pending.tmp");
			await Bun.write(destination, "original");
			await Bun.write(temp, "replacement");
			const release = await denyDelete(destination);
			try {
				await expect(replaceRecordFile(temp, destination, async () => {})).rejects.toMatchObject({ syscall: "rename" });
				expect(await Bun.file(destination).text()).toBe("original");
				expect(await Bun.file(temp).text()).toBe("replacement");
			} finally {
				release();
			}
		},
	);

	for (const changed of ["temp", "destination"]) {
		it.skipIf(process.platform !== "win32")(
			`leaves a Windows replacement of the ${changed} untouched during rollback`,
			async () => {
				const writer = new Core(testDir);
				await writer.createTaskFromInput({ title: "Original" }, false);
				const task = (await writer.fs.listTasks())[0];
				if (!task?.filePath) throw new Error("Missing task");
				const dir = dirname(task.filePath);
				const verify = await writer.fs.checkoutGuard();
				let release: (() => void) | undefined;
				let checks = 0;
				let replaced = "";
				writer.fs.checkoutGuard = async () => async () => {
					await verify();
					const files = await readdir(dir);
					const moved = files.find((file) => file.endsWith("Updated.md"));
					const temp = files.find((file) => file.endsWith(".tmp"));
					if (!moved || !temp) return;
					replaced = join(dir, changed === "temp" ? temp : moved);
					release ??= await denyDelete(join(dir, changed === "temp" ? moved : temp));
					if (++checks === 3) {
						release();
						const external = join(dir, "editor.new");
						await Bun.write(external, "external content");
						await rename(external, replaced);
					}
				};
				try {
					await expect(writer.fs.saveTask({ ...task, title: "Updated" })).rejects.toThrow(
						changed === "temp" ? "Staging file changed" : "Moved record changed",
					);
					expect(checks).toBeGreaterThanOrEqual(3);
					expect(await Bun.file(task.filePath).exists()).toBe(changed === "temp");
					expect(await Bun.file(replaced).text()).toBe("external content");
				} finally {
					release?.();
				}
			},
		);
	}
	it("publishes a complete replacement while readers still hold the previous task open", async () => {
		const writer = new Core(testDir);
		await writer.createTaskFromInput({ title: "Keep both reads" }, false);
		const path = (await writer.fs.listTasks())[0]?.filePath;
		if (!path) throw new Error("Missing task file");
		const before = await Bun.file(path).text();
		const reader = await open(path, "r");
		try {
			await writer.updateTaskFromInput("TASK-1", { addLabels: ["urgent"] }, false);
			expect(await reader.readFile("utf8")).toBe(before);
			expect((await new Core(testDir).fs.loadTask("TASK-1"))?.labels).toEqual(["urgent"]);
		} finally {
			await reader.close();
		}
	});

	it("reconciles an archive between the active and archived directory reads", async () => {
		const writer = new Core(testDir);
		await writer.createTaskFromInput({ title: "Only once" }, false);
		const reader = new Core(testDir).fs;
		const active = reader.listTasks.bind(reader);
		const archived = reader.listArchivedTasks.bind(reader);
		const scanned = createDeferred<void>();
		reader.listTasks = async () => {
			const rows = await active();
			scanned.resolve();
			return rows;
		};
		let moved = false;
		reader.listArchivedTasks = async () => {
			await scanned.promise;
			if (!moved) {
				moved = true;
				await writer.archiveTask("TASK-1", false);
			}
			return archived();
		};
		const { activeTasks, archivedTasks } = await reader.readWorkingCopyTaskLists();
		expect([...activeTasks, ...archivedTasks].map((row) => row.id)).toEqual(["TASK-1"]);
	});

	it("reapplies a board move to the record another process saved before the lock", async () => {
		const board = new Core(testDir);
		await board.createTaskFromInput({ title: "Parallel" }, false);
		const lock = board.fs.withSharedTaskLocks.bind(board.fs);
		board.fs.withSharedTaskLocks = async (rows, apply) => {
			await new Core(testDir).updateTaskFromInput("TASK-1", { addLabels: ["keep"] }, false);
			return lock(rows, apply);
		};
		await board.reorderTask({
			taskId: "TASK-1",
			targetStatus: "In Progress",
			orderedTaskIds: ["TASK-1"],
			autoCommit: false,
		});
		const saved = await new Core(testDir).fs.loadTask("TASK-1");
		expect(saved?.status).toBe("In Progress");
		expect(saved?.labels).toEqual(["keep"]);
	});

	it("allows an edit while an archive is waiting for the allocation lock, then moves the fresh file", async () => {
		const core = new Core(testDir);
		await core.createTaskFromInput({ title: "Moving" }, false);
		const lock = core.withCreateLock.bind(core);
		core.withCreateLock = async (archive) => {
			await new Core(testDir).updateTaskFromInput("1", { addLabels: ["saved"] }, false);
			return lock(archive);
		};
		expect(await core.archiveTask("1", false)).toBe(true);
		expect(await core.fs.listArchivedTasks()).toMatchObject([{ id: "TASK-1", labels: ["saved"] }]);
	});

	it("keeps a concurrent CLI save when a terminal editor closes a stale revision", async () => {
		const core = new Core(testDir);
		await core.createTaskFromInput({ title: "Original" }, false);
		core.openEditor = async (path) => {
			const content = await Bun.file(path).text();
			await new Core(testDir).updateTaskFromInput("1", { addLabels: ["winner"] }, false);
			await Bun.write(path, `${content}\nMy draft\n`);
			return true;
		};
		const result = await core.editTaskInTui("1", undefined);
		expect(result.changed).toBe(false);
		expect((await core.fs.loadTask("1"))?.labels).toEqual(["winner"]);
		if (!result.recoveryPath) throw new Error("Missing recovery copy");
		expect(await Bun.file(result.recoveryPath).text()).toContain("My draft");
		await rm(dirname(result.recoveryPath), { recursive: true });
	});

	it("refuses a milestone that does not exist when a terminal editor closes, and keeps the edited copy", async () => {
		const core = new Core(testDir);
		await core.createTaskFromInput({ title: "Task" }, false);
		await core.createTaskFromInput({ title: "Idea", status: "Draft" }, false);
		core.openEditor = async (path) => {
			const raw = await Bun.file(path).text();
			await Bun.write(path, raw.replace("labels: []", "labels: []\nmilestone: m-77"));
			return true;
		};

		for (const id of ["TASK-1", "DRAFT-1"]) {
			const result = await core.editTaskInTui(id, undefined);
			expect(result).toMatchObject({ changed: false, reason: "unsaved" });
			expect(result.error).toStartWith('Milestone "m-77" was not found in this project.');
			if (!result.recoveryPath) throw new Error("Missing recovery copy");
			expect(await Bun.file(result.recoveryPath).text()).toContain("milestone: m-77");
			await rm(dirname(result.recoveryPath), { recursive: true });
		}
		expect((await core.fs.loadTask("TASK-1"))?.milestone).toBeUndefined();
		expect((await core.fs.loadDraft("DRAFT-1"))?.milestone).toBeUndefined();
	});

	it("does not open the editor for a task whose file became unreadable after it was shown", async () => {
		const core = new Core(testDir);
		const { task, filePath } = await core.createTaskFromInput({ title: "Shown" }, false);
		if (!filePath) throw new Error("Missing task file");
		await Bun.write(filePath, "---\nid: TASK-1\ntitle: Shown: with a colon\n---\n");
		let opened = false;
		core.openEditor = async () => {
			opened = true;
			return true;
		};

		expect(await core.editTaskInTui(task.id, undefined, task)).toMatchObject({ changed: false, reason: "unreadable" });
		expect(opened).toBe(false);
	});

	it("checks the assignment outside the editor, stamps a confirmed save and preserves raw YAML", async () => {
		const core = new Core(testDir);
		await core.createTaskFromInput({ title: "Editor", assignee: ["@original"] }, false);
		core.openEditor = async (path) => {
			const raw = await Bun.file(path).text();
			await Bun.write(
				path,
				raw.replace("@original", "@new").replace("status: To Do", "status: Done\nextra: 'keep' # keep"),
			);
			return true;
		};
		let confirmed = false;
		const result = await core.editTaskInTui("1", undefined, undefined, async (message) => {
			expect(message).toContain("@original");
			confirmed = true;
			return true;
		});
		expect(confirmed).toBe(true);
		expect(result.changed).toBe(true);
		const saved = await core.fs.loadTask("TASK-1");
		expect(saved?.assignee).toEqual(["@new"]);
		expect(saved?.fieldUpdatedAt?.assignee).toBeDefined();
		expect(saved?.fieldUpdatedAt?.status).toBeDefined();
		expect(await Bun.file(saved?.filePath ?? "").text()).toContain("extra: 'keep' # keep");
	});

	it("rejects a competing dependency edit that would close a cycle", async () => {
		const first = new Core(testDir);
		await first.createTaskFromInput({ title: "First" }, false);
		await first.createTaskFromInput({ title: "Second" }, false);
		const save = first.fs.saveTask.bind(first.fs);
		first.fs.saveTask = async (task) => {
			await expect(
				new Core(testDir).updateTaskFromInput("TASK-2", { addDependencies: ["TASK-1"] }, false),
			).rejects.toThrow();
			return save(task);
		};
		await first.updateTaskFromInput("TASK-1", { addDependencies: ["TASK-2"] }, false);
		const reader = new Core(testDir).fs;
		expect((await reader.loadTask("TASK-1"))?.dependencies).toEqual(["TASK-2"]);
		expect((await reader.loadTask("TASK-2"))?.dependencies).toEqual([]);
	});

	it("serializes create-time writes and assigns unique ids by default", async () => {
		const first = new Core(testDir);
		const second = new Core(testDir);
		const firstEnteredSave = createDeferred<void>();
		const releaseFirstSave = createDeferred<void>();
		const secondEnteredSave = createDeferred<void>();
		let saveEntries = 0;

		const patchSaveTask = (core: Core) => {
			const original = core.fs.saveTask.bind(core.fs);
			core.fs.saveTask = (async (task: Task): Promise<string> => {
				saveEntries += 1;
				if (task.title === "Alpha") {
					firstEnteredSave.resolve();
					await releaseFirstSave.promise;
				}
				if (task.title === "Beta") {
					secondEnteredSave.resolve();
				}
				return await original(task);
			}) as typeof core.fs.saveTask;
		};

		patchSaveTask(first);
		patchSaveTask(second);

		const firstCreate = first.createTaskFromInput({ title: "Alpha" }, false);
		await firstEnteredSave.promise;

		const secondCreate = second.createTaskFromInput({ title: "Beta" }, false);
		await Promise.resolve();
		await Promise.resolve();
		expect(saveEntries).toBe(1);

		releaseFirstSave.resolve();
		const [createdA, createdB] = await Promise.all([firstCreate, secondCreate]);
		await secondEnteredSave.promise;

		expect(new Set([createdA.task.id, createdB.task.id]).size).toBe(2);
		expect([createdA.task.id, createdB.task.id].sort()).toEqual(["TASK-1", "TASK-2"]);
	});

	it("assigns unique ids when two draft promotions race", async () => {
		const setup = new Core(testDir);
		await setup.createTaskFromInput({ title: "Draft A", status: "Draft" }, false);
		await setup.createTaskFromInput({ title: "Draft B", status: "Draft" }, false);

		const first = new Core(testDir);
		const second = new Core(testDir);
		const firstEnteredSave = createDeferred<void>();
		const releaseFirstSave = createDeferred<void>();
		let saveEntries = 0;

		const patchSaveTask = (core: Core) => {
			const original = core.fs.saveTask.bind(core.fs);
			core.fs.saveTask = (async (task: Task): Promise<string> => {
				saveEntries += 1;
				if (task.title === "Draft A") {
					firstEnteredSave.resolve();
					await releaseFirstSave.promise;
				}
				return await original(task);
			}) as typeof core.fs.saveTask;
		};

		patchSaveTask(first);
		patchSaveTask(second);

		const promoteA = first.promoteDraft("draft-1", false);
		await firstEnteredSave.promise;

		const promoteB = second.promoteDraft("draft-2", false);
		await Promise.resolve();
		await Promise.resolve();
		expect(saveEntries).toBe(1);

		releaseFirstSave.resolve();
		await Promise.all([promoteA, promoteB]);

		const tasks = await setup.fs.listTasks();
		expect(tasks.map((task) => task.id)).toEqual(["TASK-1", "TASK-2"]);
		expect(tasks.map((task) => task.title)).toEqual(["Draft A", "Draft B"]);
	});

	it("assigns unique ids when two task demotions race", async () => {
		const setup = new Core(testDir);
		await setup.createTaskFromInput({ title: "Task A" }, false);
		await setup.createTaskFromInput({ title: "Task B" }, false);

		const first = new Core(testDir);
		const second = new Core(testDir);
		const firstEnteredSave = createDeferred<void>();
		const releaseFirstSave = createDeferred<void>();
		let saveEntries = 0;

		const patchSaveDraft = (core: Core) => {
			const original = core.fs.saveDraft.bind(core.fs);
			core.fs.saveDraft = (async (task: Task): Promise<string> => {
				saveEntries += 1;
				if (task.title === "Task A") {
					firstEnteredSave.resolve();
					await releaseFirstSave.promise;
				}
				return await original(task);
			}) as typeof core.fs.saveDraft;
		};

		patchSaveDraft(first);
		patchSaveDraft(second);

		const demoteA = first.demoteTask("task-1", false);
		await firstEnteredSave.promise;

		const demoteB = second.demoteTask("task-2", false);
		await Promise.resolve();
		await Promise.resolve();
		expect(saveEntries).toBe(1);

		releaseFirstSave.resolve();
		await Promise.all([demoteA, demoteB]);

		const drafts = await setup.fs.listDrafts();
		expect(drafts.map((draft) => draft.id)).toEqual(["DRAFT-1", "DRAFT-2"]);
		expect(drafts.map((draft) => draft.title)).toEqual(["Task A", "Task B"]);
	});

	it("preserves a concurrent milestone edit instead of restoring stale Markdown", async () => {
		const { fs } = new Core(testDir);
		await fs.createMilestoneFile("m-1", "Initial");
		const file = (await readdir(fs.milestonesDir)).find((name) => name.startsWith("m-1"));
		if (!file) throw new Error("Missing milestone");
		const path = join(fs.milestonesDir, file);
		const external = `${await Bun.file(path).text()}\nExternal edit\n`;
		const verify = await fs.checkoutGuard();
		fs.checkoutGuard = async () => async () => {
			await verify();
			await Bun.write(path, external);
		};
		expect((await fs.renameMilestone("m-1", "New title")).success).toBe(false);
		expect(await Bun.file(path).text()).toBe(external);
	});

	it("assigns unique ids when two milestone creations race", async () => {
		const first = new Core(testDir);
		const second = new Core(testDir);
		const firstEnteredWrite = createDeferred<void>();
		const releaseFirstWrite = createDeferred<void>();
		let writeEntries = 0;
		// Milestones now stage through writeRecordFile. Pause both real stores at
		// the publication boundary without patching the process-wide Bun writer.
		for (const core of [first, second]) {
			const save = core.fs.createMilestoneFile.bind(core.fs);
			core.fs.createMilestoneFile = async (...args) => {
				writeEntries += 1;
				if (args[1] === "Alpha Milestone") {
					firstEnteredWrite.resolve();
					await releaseFirstWrite.promise;
				}
				return save(...args);
			};
		}

		try {
			const firstCreate = first.createMilestone("Alpha Milestone");
			await firstEnteredWrite.promise;

			const secondCreate = second.createMilestone("Beta Milestone");
			await Promise.resolve();
			await Promise.resolve();
			expect(writeEntries).toBe(1);

			releaseFirstWrite.resolve();
			const [createdA, createdB] = await Promise.all([firstCreate, secondCreate]);

			expect(new Set([createdA.id, createdB.id]).size).toBe(2);
			expect([createdA.id, createdB.id].sort()).toEqual(["m-0", "m-1"]);
			expect(writeEntries).toBe(2);
			expect((await first.fs.listMilestones()).map((m) => m.id)).toEqual(["m-0", "m-1"]);
		} finally {
			releaseFirstWrite.resolve();
		}
	});

	it("returns a user-facing error when the create lock times out", async () => {
		const core = new Core(testDir);
		const lockEntered = createDeferred<void>();
		const releaseLock = createDeferred<void>();

		const heldLock = core.fs.withCreateLock(
			async () => {
				lockEntered.resolve();
				await releaseLock.promise;
			},
			{ timeoutMs: 5_000, retryDelayMs: 25, staleMs: 5_000 },
		);
		await lockEntered.promise;

		await expect(
			core.fs.withCreateLock(async () => undefined, {
				timeoutMs: 100,
				retryDelayMs: 25,
				staleMs: 5_000,
			}),
		).rejects.toThrow(CREATE_LOCK_ERROR_MESSAGE);

		releaseLock.resolve();
		await heldLock;
	});
});
