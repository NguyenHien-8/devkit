import { join } from "node:path";
import { assertActiveLocksHeld } from "../../../../shared/file-lock.ts";
import type { Core } from "../../../app/devkit.ts";
import { pinOwner, withScopeLocks } from "../../../infrastructure/storage/scope-registry.ts";
import { type Assessment, assessCoverage, policyFingerprint } from "../domain/coverage-gates.ts";
import { evaluate, type Observation } from "../domain/policy.ts";
import type { Project, Provider } from "../domain/provider.ts";
import { resolveHistory } from "./analyze-history.ts";
import { coverageStore } from "./coverage-store.ts";
import {
	compact,
	evidenceStore,
	findingCounts,
	hashQuality,
	type Receipt,
	type RecordData,
	referenceOf,
} from "./evidence-store.ts";
import { fingerprint } from "./fingerprint.ts";
import { patchCoverage } from "./patch.ts";
import { independent, type Job, qualityPlan } from "./plan.ts";
import { projectContext } from "./project.ts";
import { rediscover } from "./rediscover.ts";
import { runQuality } from "./run.ts";
import { revision, revisionOutsideTask } from "./scope.ts";
import { builtins, selectPlan } from "./selection.ts";
import { saveNative } from "./snapshots.ts";
import { saveTests } from "./test-store.ts";

export type TaskBinding = {
	specification?: string;
	specRevision?: string;
	claim?: { file: string; previous: string };
	pins?: string;
	validate?: () => Promise<void>;
	id: string;
	basis: string;
	criteria: number[];
};
type Options = {
	allowExecution?: boolean;
	task?: TaskBinding;
	baseline?: string;
	timeoutMs?: number;
	maxOutputBytes?: number;
	signal?: AbortSignal;
	providers?: readonly Provider[];
	session?: object;
};
const observations = new WeakMap<object, Set<string>>();
type Outcome = Observation & {
	snapshot?: string;
	findings?: Record<string, number>;
	portable?: boolean;
	identity: string;
	provider?: string;
	reused: boolean;
	durationMs?: number;
	limitations?: string[];
};
type Store = ReturnType<typeof evidenceStore>;
type Revision = Awaited<ReturnType<typeof revision>>;

async function checkSnapshot(core: Core, record: RecordData, signal: AbortSignal) {
	if (!record.snapshot) return;
	const { manifest, payload } = await (await coverageStore(core, signal)).inspect(record.snapshot);
	if (
		!manifest.managed ||
		manifest.evidence !== record.nativeReference ||
		manifest.trust !== "verified-run" ||
		payload.inputs !== record.inputs ||
		payload.report.campaign.owner !== record.project ||
		hashQuality(payload.verification.revision) !== hashQuality(record.revision)
	)
		throw new Error("Coverage snapshot does not match its evidence.");
}

async function validate(
	project: Project,
	record: RecordData,
	current: Revision,
	providers: readonly Provider[],
	signal: AbortSignal,
) {
	if (
		record.project !== project.project ||
		record.platform !== process.platform + "-" + process.arch ||
		!current?.head ||
		current.head !== record.revision?.head
	)
		return "revision";
	if (hashQuality(current) !== hashQuality(record.revision)) {
		// Re-evaluation may isolate the project policy file, but a different HEAD,
		// hidden index state, ignored paths or any other edit still invalidates it.
		if (
			!record.portable ||
			record.selection ||
			!providers.find((p) => p.id === record.provider)?.separatePolicy ||
			record.revision.dirty ||
			!current.dirty ||
			current.hidden ||
			hashQuality(
				await revisionOutsideTask(project.source, join(project.core.fs.devkitDir, "quality.json"), signal),
			) !== hashQuality(record.revision)
		)
			return "revision";
	}
	const target = await projectContext(project.core, record.request.packageRoot);
	await checkSnapshot(project.core, record, signal);
	const { provider, tool } = await selectPlan(target, record.request, providers);
	const inputs = await fingerprint(target, provider, tool, record.request, record.selection, signal);
	if (
		inputs.fingerprint !== record.inputs ||
		inputs.executable !== record.executable ||
		target.project !== record.project
	)
		return "inputs";
}
function eligible(record: RecordData, ref: string, session?: Set<string>) {
	return (
		!record.limitations.includes("native-toolchain") && ((record.portable && !record.selection) || !!session?.has(ref))
	);
}
export async function inspectStored(core: Core, ref: string) {
	const project = await projectContext(core);
	const record = evidenceStore(project).read(ref);
	const reason = await validate(
		project,
		record,
		await revision(project.source),
		builtins,
		new AbortController().signal,
	);
	return {
		reference: ref,
		identity: record.identity,
		nativeReference: record.nativeReference,
		snapshot: record.snapshot,
		selection: record.request,
		passes: record.passes,
		provider: record.provider,
		version: record.version,
		project: record.project,
		revision: record.revision,
		summary: record.summary,
		coverage: record.coverage && { ...record.coverage, sources: undefined },
		inputs: record.inputs,
		limitations: record.limitations,
		current: !reason,
		reason,
		reusable: !reason && eligible(record, ref),
	};
}
function baseline(store: Store, ref: string | undefined, record?: RecordData) {
	if (!ref || !record?.lineSet || ref === referenceOf(record)) return;
	try {
		const base = store.read(ref);
		if (
			base.identity === record.identity &&
			base.provider === record.provider &&
			base.version === record.version &&
			base.executable === record.executable &&
			base.platform === record.platform &&
			base.lineSet &&
			base.selection?.digest === record.selection?.digest &&
			base.portable
		) {
			const exact =
				hashQuality(base.revision) === hashQuality(record.revision) &&
				base.inputs === record.inputs &&
				base.lineSet === record.lineSet;
			const cross =
				base.coverageRevision &&
				record.coverageRevision &&
				base.coverageRevision !== record.coverageRevision &&
				!record.revision?.dirty &&
				!base.revision?.dirty &&
				base.coverage?.complete &&
				record.coverage?.complete;
			if (exact || cross)
				return {
					...base,
					incomparable:
						!exact &&
						(base.inputs !== record.inputs ||
							!base.coverage?.basis ||
							base.lineSet !== record.lineSet ||
							base.coverage.basis !== record.coverage?.basis),
				};
		}
	} catch {
		return;
	}
}
function failure(job: Job, status: string, reason: string): Outcome {
	return {
		identity: job.identity,
		provider: job.provider,
		status,
		reason,
		verified: false,
		summary: {},
		reused: false,
	};
}

export async function runProfile(core: Core, name: string, options: Options = {}) {
	if (options.allowExecution !== true) throw new Error("Pass --allow-execution to trust these project tools.");
	const pin = pinOwner(core.fs.rootDir);
	if (!pin) return evaluateProfile(core, name, options, true);
	const lost = new AbortController();
	const signal = AbortSignal.any([lost.signal, ...(options.signal ? [options.signal] : [])]);
	let pending: Promise<ProfileReport> | undefined;
	try {
		return await withScopeLocks(
			pin.root,
			[pin.id],
			async () => {
				pin.check();
				signal.throwIfAborted();
				pending = evaluateProfile(core, name, { ...options, signal }, true);
				const report = await pending;
				pin.check();
				assertActiveLocksHeld();
				return report;
			},
			signal,
			(error) => lost.abort(error),
		);
	} finally {
		if (lost.signal.aborted) await pending?.catch(() => undefined);
	}
}

export const profileStatus = (core: Core, name: string, options: Options = {}) =>
	evaluateProfile(core, name, options, false);
export type ProfileReport = Awaited<ReturnType<typeof evaluateProfile>>;

async function evaluateProfile(core: Core, name: string, options: Options, run: boolean) {
	const providers = options.providers ?? builtins;
	options.signal?.throwIfAborted();
	const plan = await qualityPlan(core, name, providers);
	const project = await projectContext(core);
	if (plan.project !== project.project) throw new Error("Owner changed while planning quality checks.");
	const { task } = options;
	if (run) await task?.validate?.();
	const session = options.session ? (observations.get(options.session) ?? new Set<string>()) : undefined;
	if (session && options.session) observations.set(options.session, session);
	if (task && plan.jobs.some((j) => j.steps.some((s) => s.criteria?.some((c) => !task.criteria.includes(c)))))
		throw new Error("Unknown Task acceptance criterion.");
	const limit = (n: number | undefined, max: number) => {
		if (n === undefined) return max;
		if (!Number.isSafeInteger(n) || n < 1) throw new Error("Expected a positive resource limit.");
		return Math.min(max, n);
	};
	const deadline = AbortSignal.timeout(limit(options.timeoutMs, plan.timeoutMs));
	const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
	const budget = { remaining: limit(options.maxOutputBytes, plan.maxOutputBytes), exceeded: false };
	const store = evidenceStore(project);
	const key = hashQuality(task?.pins ? [name, task.id, task.pins] : [name, task?.id]);
	const basis = task?.pins ? hashQuality([task.basis, task.pins]) : (task?.basis ?? "project");
	let latest: Receipt | undefined;
	try {
		latest = store.latest(key);
	} catch {
		if (!run) throw new Error("Profile receipt is damaged. Re-run the authorized profile.");
	}
	const comparison = options.baseline ?? (latest?.basis === basis ? latest.baseline : undefined);
	if (comparison !== undefined && !/^quality:v1:[a-f0-9]{64}$/.test(comparison))
		throw new Error("Invalid baseline reference.");
	// The same comparison is used for patch analysis, dependencies and final gates.
	let checkedBaseline = comparison;
	if (comparison) {
		try {
			await checkSnapshot(core, store.read(comparison), signal);
		} catch {
			signal.throwIfAborted();
			checkedBaseline = undefined;
		}
	}
	const entries: Record<string, string> = {};
	if (latest?.basis === basis)
		for (const job of plan.jobs) {
			const ref = latest.entries[job.identity];
			if (ref) {
				try {
					store.read(ref);
					entries[job.identity] = ref;
				} catch {
					/* A damaged record must not block publication of independent results. */
				}
			}
		}
	const inspectInputs = run || Object.keys(entries).length > 0;
	const before = inspectInputs ? await revision(project.source, signal) : null;
	const outcomes: Outcome[] = [];
	let historical = false;
	const records = new Map<string, RecordData>();
	const executed = new Set<string>();
	async function resolve(job: Job): Promise<Outcome> {
		if (job.unavailable) return failure(job, "unavailable", job.unavailable);
		const ref = entries[job.identity];
		let reason = latest && latest.basis !== basis ? "requirements changed" : "missing";
		if (ref) {
			try {
				const old = store.read(ref);
				let stale =
					old.identity !== job.identity ? "selection" : await validate(project, old, before, providers, signal);
				// Only assess an existing reviewed claim against its pre-append inputs.
				// This path cannot supply execution reuse or authorize a new claim.
				if (
					!run &&
					stale === "revision" &&
					task?.claim &&
					latest?.specRevision === task.claim.previous &&
					old.portable &&
					!old.selection &&
					before?.head === old.revision?.head &&
					!before?.hidden &&
					!old.revision?.dirty
				) {
					const original = await revisionOutsideTask(project.source, task.claim.file, signal);
					stale = await validate(project, old, original, providers, signal);
					if (!stale) historical = true;
				}
				if (!stale && old.selection && old.portable && run) {
					const target = await projectContext(core, old.request.packageRoot);
					const { provider, tool } = await selectPlan(target, old.request, providers);
					const resolved = await rediscover(target, provider, tool, old.request, signal, budget);
					if (
						resolved &&
						resolved.fingerprint === old.inputs &&
						!resolved.limitations.length &&
						hashQuality(resolved.selection) === hashQuality(old.selection)
					) {
						session?.add(ref);
						records.set(job.identity, old);
						return outcome(old, true);
					}
				}
				if (!stale && eligible(old, ref, run ? undefined : session) && !(run && old.selection)) {
					records.set(job.identity, old);
					return outcome(old, true);
				}
				reason = stale ?? "review-required";
			} catch {
				reason = "invalid or unavailable evidence";
			}
		}
		if (!run) return { ...failure(job, ref ? "stale" : "missing", reason), reference: ref };
		if (signal.aborted || budget.exceeded) return failure(job, "cancelled", "Profile execution limit reached.");
		executed.add(job.identity);
		const result = await runQuality(
			core,
			{ ...job.request, allowExecution: true, persistCoverage: true },
			signal,
			providers,
			budget,
		);
		if (!result.evidence.verified || hashQuality(before) !== hashQuality(result.revision)) {
			await saveTests(core, result, signal, undefined, name, task);
			return {
				...failure(
					job,
					result.status === "passed" ? "stale" : result.status,
					result.reason ?? result.evidence.reason ?? "Revision changed.",
				),
				summary: result.summary,
				findings: findingCounts(result),
				limitations: result.evidence.limitations,
				durationMs: result.durationMs,
			};
		}
		const body = compact(result, job.identity, job.request);
		if (result.inventory?.campaign) body.snapshot = await saveNative(core, result, signal, name);

		const base = baseline(store, checkedBaseline, body);
		if (
			body.coverage &&
			result.inventory?.campaign &&
			base?.coverageRevision &&
			body.coverageRevision &&
			!body.revision?.dirty &&
			!base.revision?.dirty
		) {
			const target = await projectContext(core, body.request.packageRoot);
			body.coverage.patch = await patchCoverage(
				target.root,
				base.coverageRevision,
				body.coverageRevision,
				result.inventory.campaign,
				signal,
				body.request.packageRoot,
			).catch(() => undefined);
		}
		await saveTests(core, result, signal, body.snapshot, name, task, referenceOf(body));
		records.set(job.identity, body);
		return outcome(body, false);
	}
	function outcome(body: RecordData, reused: boolean): Outcome {
		return {
			identity: body.identity,
			provider: body.provider,
			reused,
			reference: referenceOf(body),
			snapshot: body.snapshot,
			status: body.status,
			verified: body.verified,
			summary: body.summary,
			findings: body.findings,
			lines: body.lines,
			covered: body.covered,
			coverage: body.coverage,
			coverageRevision: body.coverageRevision,
			limitations: body.limitations,
			portable: body.portable && !body.selection,
			durationMs: body.durationMs,
		};
	}
	const assessed = new Map<string, Assessment>();
	const policyInputs = { rules: plan.rules, policy: plan.policy, profile: name, gates: plan.gates };
	async function assess(job: Job, result: Outcome) {
		if (!job.request.coverage || !result.verified || !plan.gates.length) return;
		if (!result.snapshot) throw Error("Missing profile coverage snapshot.");
		const history = await resolveHistory(
			core,
			{
				history: comparison && !checkedBaseline ? "analyze" : "compare",
				snapshot: result.snapshot,
				ancestorOnly: true,
				baseline: checkedBaseline,
			},
			signal,
		);
		const report = assessCoverage({
			...policyInputs,
			...history,
			verified: true,
			reason: comparison && !checkedBaseline ? "invalid-baseline" : history.reason,
		});
		assessed.set(job.identity, report);
	}
	const blocked = new Set<string>();
	for (let i = 0; i < plan.jobs.length; ) {
		const batch: Job[] = [];
		while (i < plan.jobs.length && batch.length < plan.concurrency) {
			const job = plan.jobs[i];
			if (!job) break;
			if (batch.length && (!independent(job, batch) || job.after.length)) break;
			batch.push(job);
			i++;
			if (!job.independent) break;
		}
		const settled = await Promise.allSettled(
			batch.map((job) =>
				job.after.some((id) => blocked.has(id)) ? failure(job, "blocked", "Dependency failed.") : resolve(job),
			),
		);
		const fresh: RecordData[] = [];
		for (const [index, status] of settled.entries()) {
			const job = batch[index];
			if (!job) throw new Error("Invalid quality batch.");
			const result =
				status.status === "fulfilled"
					? status.value
					: failure(job, signal.aborted ? "cancelled" : "error", "Quality check could not finish.");
			await assess(job, result);
			outcomes.push(result);
			if (
				!result.verified ||
				job.steps.some(
					(s) =>
						!evaluate(
							s,
							result,
							plan.rules,
							baseline(store, checkedBaseline, records.get(job.identity)),
							assessed.get(job.identity),
						).passed,
				)
			)
				for (const step of job.steps) blocked.add(step.id);
			if (!result.verified) {
				delete entries[job.identity];
			} else if (result.reference) {
				entries[job.identity] = result.reference;
				const body = records.get(job.identity);
				if (body && !result.reused) fresh.push(body);
			}
		}
		if (run && !signal.aborted && !budget.exceeded) {
			await task?.validate?.();
			await store.publish(
				{ name: key, basis, profile: plan.execution, entries, baseline: comparison, specRevision: task?.specRevision },
				fresh,
				signal,
			);
			for (const item of fresh) session?.add(referenceOf(item));
		}
	}
	if (signal.aborted)
		throw new Error(deadline.aborted ? "Quality profile deadline exceeded." : "Quality profile cancelled.");
	const after = inspectInputs ? await revision(project.source, signal) : null;
	const changed =
		hashQuality(before) !== hashQuality(after) ||
		hashQuality(plan) !== hashQuality(await qualityPlan(core, name, providers));
	const checks = [];
	for (const [i, job] of plan.jobs.entries()) {
		let result = outcomes[i];
		if (!result) throw new Error("Incomplete profile.");
		const record = records.get(job.identity);
		if (
			changed ||
			budget.exceeded ||
			(run && record && (await validate(project, record, after, providers, signal).catch(() => "inputs")))
		)
			result = failure(job, "stale", budget.exceeded ? "Profile output limit exceeded." : "Project or inputs changed.");
		const base = baseline(store, checkedBaseline, record);
		const assessment = result.verified ? assessed.get(job.identity) : undefined;
		checks.push({
			coverageGates: assessment && {
				id: assessment.id,
				policy: assessment.policy,
				revision: assessment.revision,
				baseline: assessment.baseline,
				limitations: assessment.limitations,
				conditions: assessment.conditions,
				verdict: assessment.verdict,
			},
			...result,
			coverage: result.coverage && { ...result.coverage, sources: undefined },
			comparison:
				comparison && result.coverage
					? {
							base: base?.coverageRevision,
							candidate: record?.coverageRevision,
							comparable: !!base && !base.incomparable,
						}
					: undefined,
			gates: job.steps.map((s) => evaluate(s, result, plan.rules, base, assessment)),
		});
	}
	signal.throwIfAborted();
	if (run) await task?.validate?.();
	const remaining = [...new Set(checks.flatMap((c) => c.gates.filter((g) => !g.passed).map((g) => g.id)))];
	const verdict = remaining.length ? "blocked" : "passed";
	return {
		schemaVersion: 1,
		profile: name,
		project: plan.project,
		execution: plan.execution,
		task: task?.id,
		policy: plan.policy,
		policyFingerprint: policyFingerprint(policyInputs),
		baseline: comparison,
		historical,
		requiredEvaluation: hashQuality([
			basis,
			name,
			comparison,
			checks.flatMap((c) => c.gates.filter((g) => g.required).map((g) => [c.identity, g])),
		]),
		evaluation: hashQuality([
			plan.rules,
			plan.gates,
			comparison,
			basis,
			checks.map((c) => [c.identity, c.status, c.reference, c.gates]),
		]),
		verdict,
		remaining,
		checks,
		executed: executed.size,
		reused: checks.filter((c) => c.reused).length,
		next: remaining.length
			? "Inspect required conditions and run missing checks with --allow-execution."
			: "Review evidence against acceptance criteria.",
	};
}
