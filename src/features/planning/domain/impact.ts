import { getRevision } from "../../../shared/revision.ts";
import { canonicalTaskId } from "../../tasks/domain/task-id.ts";
import type { Task } from "../../tasks/types/tasks.ts";

type Assessment = { basis: string; blockers: string[] };
// Postorder, with a shared result per prerequisite in this owner snapshot.
// Keep leaf hashes stable for existing direct-only assessments.
export function dependencyImpact(
	lookup: (key: string) => Task[],
	basis: (task: Task) => string,
	complete: (task: Task) => boolean,
) {
	const results = new Map<string, Assessment>();
	function resolve(id: string): Assessment {
		const key = canonicalTaskId(id);
		const pending = [key];
		const visiting = new Set<string>();
		while (pending.length) {
			const current = pending.at(-1);
			if (current === undefined) break;
			if (results.has(current)) {
				pending.pop();
				continue;
			}
			const matches = lookup(current);
			const task = matches[0];
			if (matches.length !== 1 || !task) {
				results.set(current, { basis: "unresolved", blockers: [current] });
				continue;
			}
			const dependencies = task.dependencies.map((dep) => canonicalTaskId(dep));
			if (!visiting.has(current)) {
				visiting.add(current);
				for (const dep of dependencies) if (!visiting.has(dep) && !results.has(dep)) pending.push(dep);
				continue;
			}
			const inputs = dependencies.map((dep) => results.get(dep) ?? { basis: "cycle", blockers: [dep] });
			// Keep a witness per direct branch. Copying every ancestor list into every
			// intermediate node takes quadratic space for one unfinished chain.
			const blocker =
				inputs.find((input) => input.blockers.length)?.blockers[0] ?? (complete(task) ? undefined : task.id);
			const own = basis(task);
			results.set(current, {
				basis: inputs.length ? getRevision(JSON.stringify([own, inputs.map((i) => i.basis)])) : own,
				blockers: blocker ? [blocker] : [],
			});
			visiting.delete(current);
			pending.pop();
		}
		const result = results.get(key);
		if (!result) throw new Error("Missing dependency analysis.");
		return result;
	}
	return resolve;
}
