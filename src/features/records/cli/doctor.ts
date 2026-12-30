import * as clack from "@clack/prompts";
import type { Command } from "commander";
import { addHelpSchema } from "../../../app/cli/help-schema.ts";
import { hasInteractiveTTY } from "../../../app/cli/options.ts";
import { requireProjectRoot } from "../../../app/cli/project.ts";
import { Core } from "../../../app/index.ts";
import { isReservedTaskPrefix } from "../../settings/domain/prefix-config.ts";
import { type DependencyDefects, findDependencyDefects } from "../../tasks/domain/task-builders.ts";
import type { UnreadableTaskFile } from "../../tasks/domain/task-path.ts";
import type { ContentDuplicateRepairPlan, DuplicateRepairPlan } from "../../tasks/services/duplicate-task-repair.ts";
import type { UnmarkedSectionRepairPlan } from "../../tasks/services/unmarked-section-repair.ts";
import {
	type ContentIdentityReport,
	type DraftIdentityFindings,
	formatDuplicateTaskIdWarning,
	hasContentIdentityIssues,
	hasDraftIdentityFindings,
} from "../domain/duplicate-detection.ts";
export function registerDoctorCommands(program: Command) {
	async function repairSections(core: Core, plan: UnmarkedSectionRepairPlan) {
		if (plan.repairableFiles.length > 0) {
			const result = await core.repairUnmarkedTaskSections(plan);
			console.log(`\nAdded section markers to ${pluralizeFiles(result.repairedFiles.length, "task or draft")}.`);
			for (const file of result.repairedFiles) {
				const titles = file.findings
					.filter((finding) => finding.repairable)
					.map((finding) => finding.title)
					.join(", ");
				console.log(`  ${file.projectPath} (${titles})`);
			}
		}
	}

	function printUnmarkedSectionsReport(plan: UnmarkedSectionRepairPlan): void {
		if (plan.repairableFiles.length > 0) {
			console.log("\nUnmarked task or draft sections (repairable):");
			for (const file of plan.repairableFiles) {
				const titles = file.findings
					.filter((finding) => finding.repairable)
					.map((finding) => finding.title)
					.join(", ");
				console.log(`  - ${file.projectPath}: ${titles}`);
			}
		}
		if (plan.blockedFiles.length > 0) {
			console.log("\nAmbiguous unmarked task or draft sections (manual review required):");
			for (const file of plan.blockedFiles) {
				for (const finding of file.findings.filter((item) => !item.repairable)) {
					console.log(`  - ${file.projectPath}:${finding.line} (${finding.title}): ${finding.reason}`);
				}
			}
		}
	}

	function printDuplicateRepairPlan(plan: DuplicateRepairPlan): void {
		if (plan.groups.length > 0) {
			console.log(formatDuplicateTaskIdWarning(plan.groups));
			console.log("\nRepair preview (no files changed):");
			for (const change of plan.changes) {
				console.log(`  ${change.sourcePath}`);
				console.log(`    ${change.oldId} -> ${change.newId}`);
				console.log(`    new path: ${change.targetPath}`);
			}
		}
		if (plan.crossBranchFindings.length > 0) {
			console.log("\nPossible cross-branch ID collisions (diagnostic only):");
			for (const finding of plan.crossBranchFindings) {
				console.log(`  ${finding.id}:`);
				for (const location of finding.locations) {
					console.log(`    - ${location.branch}:${location.path} (${location.state})`);
				}
			}
			console.log("Switch to the affected branches and reconcile these paths; DevKit will not edit another branch.");
		}
		if (plan.groups.length > 0) {
			if (plan.references.length > 0) {
				console.log("\nReferences requiring human review after repair:");
				for (const reference of plan.references) {
					console.log(`  ${reference.path}:${reference.line} [${reference.ids.join(", ")}]`);
					if (reference.text) console.log(`    ${reference.text}`);
				}
				console.log("These references are not changed automatically because the original ID is ambiguous.");
			}
			if (!plan.referenceScanComplete) {
				console.log("\nReference scan incomplete; repair is blocked. See the failures below.");
			} else if (plan.references.length === 0) {
				console.log("\nNo textual references to the duplicate IDs were found in devkit Markdown files.");
			}
		}
		if (plan.blockedReasons.length > 0) {
			console.log("\nRepair is blocked:");
			for (const reason of plan.blockedReasons) console.log(`  - ${reason}`);
		}
	}

	function printUnreadableTaskFiles(files: UnreadableTaskFile[]): void {
		if (files.length === 0) return;
		console.log("\nUnreadable task files:");
		for (const file of files) console.log(`  - ${file.path}: ${file.reason}`);
		console.log(
			"Repair the header between the --- lines (for example, remove leftover Git conflict markers) or the file permissions. Until then, lists and searches leave these tasks out.",
		);
	}

	function pluralizeFiles(count: number, noun: string): string {
		return `${count} ${noun} ${count === 1 ? "file" : "files"}`;
	}

	function printContentIdentityReport(report: ContentIdentityReport, repairPlan?: ContentDuplicateRepairPlan): void {
		const sections = [
			["document", report.documents],
			["decision", report.decisions],
		] as const;
		for (const [label, issues] of sections) {
			if (issues.duplicates.length > 0) {
				console.log(`\nDuplicate ${label} IDs:`);
				for (const group of issues.duplicates) {
					console.log(`  ${group.id}:`);
					for (const path of group.paths) console.log(`    - ${path}`);
				}
			}
			if (issues.missingIds.length > 0) {
				console.log(`\nMalformed ${label} files without an id in frontmatter:`);
				for (const path of issues.missingIds) console.log(`  - ${path}`);
				console.log(`Add an id to each file; these ${label}s cannot be addressed until then.`);
			}
			if (issues.unreadable.length > 0) {
				console.log(`\nUnreadable ${label} files or directories:`);
				for (const path of issues.unreadable) console.log(`  - ${path}`);
				console.log(`Repair the frontmatter or file permissions; identity could not be checked for these ${label}s.`);
			}
		}
		if (!repairPlan || repairPlan.groups.length === 0) return;
		if (repairPlan.changes.length > 0) {
			console.log("\nDocument and decision repair preview (no files changed):");
			for (const change of repairPlan.changes) {
				console.log(
					`  ${change.sourcePath} (keeps ${repairPlan.groups.find((g) => g.kind === change.kind && g.id === change.oldId.toLowerCase())?.keeperPath ?? "first record"})`,
				);
				console.log(`    ${change.oldId} -> ${change.newId}`);
				console.log(`    new path: ${change.targetPath}`);
			}
		}
		if (repairPlan.references.length > 0) {
			console.log("\nDocument and decision references requiring human review after repair:");
			for (const reference of repairPlan.references) {
				console.log(`  ${reference.path}:${reference.line} [${reference.ids.join(", ")}]`);
				if (reference.text) console.log(`    ${reference.text}`);
			}
			console.log("These references are not changed automatically because the original ID is ambiguous.");
		}
		if (!repairPlan.referenceScanComplete) {
			console.log("\nReference scan incomplete; repair is blocked. See the failures below.");
		}
		if (repairPlan.blockedReasons.length > 0) {
			console.log("\nDocument and decision repair is blocked:");
			for (const reason of repairPlan.blockedReasons) console.log(`  - ${reason}`);
		}
	}

	function printDraftIdentityReport(findings: DraftIdentityFindings): void {
		if (findings.duplicates.length > 0) {
			console.log("\nDuplicate draft IDs (diagnostic only):");
			for (const group of findings.duplicates) {
				console.log(`  ${group.id}:`);
				for (const path of group.paths) console.log(`    - ${path}`);
			}
			console.log("Rename one file to a distinct numeric id, then make its frontmatter agree.");
		}
		if (findings.drifted.length > 0) {
			console.log("\nDrifted draft files (frontmatter id does not match filename):");
			for (const drift of findings.drifted) {
				console.log(
					`  - ${drift.path}: frontmatter declares ${drift.frontmatterId}, filename declares ${drift.filenameId}`,
				);
			}
			console.log("Fix the frontmatter id or rename each file so they agree.");
		}
		if (findings.unreadable.length > 0) {
			console.log("\nUnreadable draft files or directories:");
			for (const path of findings.unreadable) console.log(`  - ${path}`);
			console.log("Repair the YAML/frontmatter or file permissions; identity could not be checked for these drafts.");
		}
	}

	function printDependencyDefectsReport(defects: DependencyDefects): void {
		if (defects.selfDependencies.length > 0) {
			console.log("\nSelf-referential dependencies (diagnostic only):");
			for (const finding of defects.selfDependencies) {
				const spelling = finding.dependency === finding.taskId ? "" : ` (recorded as "${finding.dependency}")`;
				console.log(`  - ${finding.taskId} depends on itself${spelling}`);
			}
			console.log(
				"Rewrite the task's dependencies without its own ID: 'devkit task edit <id> --dep <ids>' (or --clear-deps). Restore an archived task first: 'devkit task restore <id>'.",
			);
		}
		if (defects.cycles.length > 0) {
			console.log("\nDependency cycles (diagnostic only):");
			for (const cycle of defects.cycles) console.log(`  - ${cycle.join(" -> ")}`);
			console.log(
				"Break each cycle by rewriting one task's dependencies: 'devkit task edit <id> --dep <ids>' (or --clear-deps). Restore an archived task first: 'devkit task restore <id>'.",
			);
		}
	}

	addHelpSchema(program.command("doctor"), {
		notes: [
			"Inspects tasks, documents, and decisions, including completed and archived ones, plus drafts, unmarked task/draft sections, and dependencies. With --fix, atomically renames duplicate IDs and wraps unambiguous unmarked task/draft sections in BEGIN/END markers while reporting ambiguous sections and text references for human review.",
		],
		examples: ["devkit doctor", "devkit doctor --fix", "devkit doctor --fix --yes"],
	})
		.description(
			"diagnose and safely repair duplicate IDs and unmarked task/draft sections, and report unreadable files and dependency defects",
		)
		.option("--fix", "apply the displayed duplicate ID and unmarked-section repairs")
		.option("--yes", "confirm --fix without prompting")
		.action(async (options: { fix?: boolean; yes?: boolean }) => {
			if (options.yes && !options.fix) {
				console.error("--yes can only be used together with --fix.");
				process.exitCode = 1;
				return;
			}

			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			try {
				const config = await core.filesystem.loadConfig();
				const taskPrefix = config?.prefixes?.task;
				const reservedTaskPrefix = taskPrefix && isReservedTaskPrefix(taskPrefix) ? taskPrefix : null;
				if (reservedTaskPrefix) {
					console.error(
						`Task prefix "${reservedTaskPrefix}" collides with a reserved prefix (draft, doc, decision); tasks are misrouted as that entity type.`,
					);
					console.error(
						"There is no automated migration. Rename the affected task files and IDs to a non-reserved prefix, then set task_prefix in the project config file to match.",
					);
					process.exitCode = 1;
					if (options.fix) {
						console.error("Resolve the reserved task prefix before running --fix.");
						return;
					}
				}

				const plan = await core.previewDuplicateTaskIdRepair({ includeBranches: true });
				const unreadableTaskFiles = await core.filesystem.findUnreadableTaskFiles(
					await core.readTaskSnapshot({ refreshCrossBranch: false }),
				);
				const contentIdentity = await core.diagnoseContentIdentity();
				const contentPlan = await core.previewDuplicateContentIdRepair();
				const contentIdentityBroken = hasContentIdentityIssues(contentIdentity);
				const nonRepairableContentIssues =
					contentIdentity.documents.missingIds.length > 0 ||
					contentIdentity.documents.unreadable.length > 0 ||
					contentIdentity.decisions.missingIds.length > 0 ||
					contentIdentity.decisions.unreadable.length > 0;
				const draftIdentity = await core.filesystem.diagnoseDraftIdentity();
				const draftIdentityBroken = hasDraftIdentityFindings(draftIdentity);
				const unmarkedSectionsPlan = await core.previewUnmarkedTaskSectionRepair();
				const hasUnmarkedSections = unmarkedSectionsPlan.files.length > 0;
				const repairsUnmarkedSections = unmarkedSectionsPlan.repairableFiles.length > 0;
				const blockedUnmarkedSections = unmarkedSectionsPlan.blockedFiles.length > 0;
				const dependencyDefects = await findDependencyDefects(core);
				const dependenciesBroken = dependencyDefects.selfDependencies.length > 0 || dependencyDefects.cycles.length > 0;
				const hasFindings =
					plan.groups.length > 0 ||
					plan.crossBranchFindings.length > 0 ||
					unreadableTaskFiles.length > 0 ||
					contentIdentityBroken ||
					draftIdentityBroken ||
					hasUnmarkedSections ||
					dependenciesBroken;
				if (!hasFindings && !reservedTaskPrefix) {
					console.log("No duplicate IDs, self-referential dependencies, or dependency cycles found.");
				}
				if (!hasFindings) return;

				const repairsTaskDuplicates = plan.groups.length > 0;
				const repairsContentDuplicates = contentPlan.groups.length > 0;
				const anyDuplicateRepair = repairsTaskDuplicates || repairsContentDuplicates;
				const anyRepair = anyDuplicateRepair || repairsUnmarkedSections;
				const allDuplicatesRepairable =
					(!repairsTaskDuplicates || plan.repairable) && (!repairsContentDuplicates || contentPlan.repairable);
				printDuplicateRepairPlan(plan);
				printUnreadableTaskFiles(unreadableTaskFiles);
				printContentIdentityReport(contentIdentity, contentPlan);
				printDraftIdentityReport(draftIdentity);
				printUnmarkedSectionsReport(unmarkedSectionsPlan);
				printDependencyDefectsReport(dependencyDefects);
				if (!options.fix) {
					if (anyRepair && allDuplicatesRepairable) {
						console.log("\nRun 'devkit doctor --fix' to apply this repair after reviewing the preview.");
					} else if (anyDuplicateRepair) {
						console.log("\nResolve the blocked reasons above, then run 'devkit doctor' again.");
					}
					if (hasFindings) process.exitCode = 1;
					return;
				}
				if (!anyRepair) {
					console.error("The reported findings cannot be repaired automatically; resolve them by hand.");
					process.exitCode = 1;
					return;
				}
				if (!allDuplicatesRepairable) {
					process.exitCode = 1;
					return;
				}

				let confirmed = Boolean(options.yes);
				if (!confirmed) {
					if (!hasInteractiveTTY) {
						console.error("Interactive confirmation is unavailable. Review the preview, then use --fix --yes.");
						process.exitCode = 1;
						return;
					}
					const actions: string[] = [];
					if (repairsTaskDuplicates) actions.push(`rename ${pluralizeFiles(plan.changes.length, "duplicate task")}`);
					const docChangesCount = contentPlan.changes.filter((change) => change.kind === "document").length;
					const decisionChangesCount = contentPlan.changes.filter((change) => change.kind === "decision").length;
					if (docChangesCount > 0) actions.push(`rename ${pluralizeFiles(docChangesCount, "duplicate document")}`);
					if (decisionChangesCount > 0) {
						actions.push(`rename ${pluralizeFiles(decisionChangesCount, "duplicate decision")}`);
					}
					if (repairsUnmarkedSections) {
						actions.push(
							`add section markers to ${pluralizeFiles(unmarkedSectionsPlan.repairableFiles.length, "file")}`,
						);
					}
					const question = actions.join(" and ");
					const confirmation = await clack.confirm({
						message: `${question.charAt(0).toUpperCase()}${question.slice(1)}?`,
						initialValue: false,
					});
					confirmed = !clack.isCancel(confirmation) && confirmation === true;
				}
				if (!confirmed) {
					console.log("Repair cancelled. No files changed.");
					return;
				}

				if (repairsTaskDuplicates) {
					const result = await core.repairDuplicateTaskIds(plan.fingerprint);
					console.log(`\nRepaired ${pluralizeFiles(result.repairedFiles, "duplicate task")}.`);
					for (const change of result.changes) {
						console.log(`  ${change.sourcePath} -> ${change.targetPath} (${change.oldId} -> ${change.newId})`);
					}
					if (result.references.length > 0) {
						console.log(
							`Review the ${result.references.length} reported reference ${result.references.length === 1 ? "line" : "lines"}; they were intentionally not changed.`,
						);
					}
					console.log("Verification passed: no duplicate task IDs remain.");
				}
				if (repairsContentDuplicates) {
					const result = await core.repairDuplicateContentIds(contentPlan.fingerprint);
					const docRepaired = result.changes.filter((change) => change.kind === "document").length;
					const decisionRepaired = result.changes.filter((change) => change.kind === "decision").length;
					const summaryParts: string[] = [];
					if (docRepaired > 0) summaryParts.push(pluralizeFiles(docRepaired, "duplicate document"));
					if (decisionRepaired > 0) summaryParts.push(pluralizeFiles(decisionRepaired, "duplicate decision"));
					console.log(`\nRepaired ${summaryParts.join(" and ")}.`);
					for (const change of result.changes) {
						console.log(`  ${change.sourcePath} -> ${change.targetPath} (${change.oldId} -> ${change.newId})`);
					}
					if (result.references.length > 0) {
						console.log(
							`Review the ${result.references.length} reported reference ${result.references.length === 1 ? "line" : "lines"}; they were intentionally not changed.`,
						);
					}
					console.log("Verification passed: no duplicate document or decision IDs remain.");
				}
				let remainingBlockedUnmarked = blockedUnmarkedSections;
				if (repairsUnmarkedSections) {
					const effectiveUnmarkedPlan = repairsTaskDuplicates
						? await core.previewUnmarkedTaskSectionRepair()
						: unmarkedSectionsPlan;
					remainingBlockedUnmarked = effectiveUnmarkedPlan.blockedFiles.length > 0;
					await repairSections(core, effectiveUnmarkedPlan);
				}
				if (remainingBlockedUnmarked) {
					console.log("Ambiguous unmarked section findings still require manual review.");
					process.exitCode = 1;
				}
				if (plan.crossBranchFindings.length > 0) {
					console.log("Cross-branch findings remain diagnostic-only and still require branch-by-branch review.");
					process.exitCode = 1;
				}
				if (unreadableTaskFiles.length > 0) {
					console.log("Unreadable task files still require manual repair.");
					process.exitCode = 1;
				}
				if (nonRepairableContentIssues) {
					console.log("Malformed or unreadable document and decision findings still require manual review.");
					process.exitCode = 1;
				}
				if (draftIdentityBroken) {
					console.log("Draft identity findings remain diagnostic-only and still require manual review.");
					process.exitCode = 1;
				}
				// Diagnosed again after the repair: renaming a duplicate can resolve a dependency finding
				// or materialize a new one from a dangling reference, so the report and final status must
				// reflect the repaired corpus, not the preview snapshot.
				const remainingDependencyDefects = await findDependencyDefects(core);
				if (remainingDependencyDefects.selfDependencies.length > 0 || remainingDependencyDefects.cycles.length > 0) {
					printDependencyDefectsReport(remainingDependencyDefects);
					console.log("Dependency findings remain diagnostic-only and still require manual repair.");
					process.exitCode = 1;
				}
			} catch (error) {
				console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
			}
		});
}
