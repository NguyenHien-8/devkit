import {
	AcceptanceCriteriaManager,
	DefinitionOfDoneManager,
	updateStructuredSections,
} from "../../../infrastructure/markdown/structured-sections.ts";
import { taskWithDetails } from "../../../infrastructure/markdown/task-body.ts";
import { taskRevision } from "../domain/task-fields.ts";
import type { Task } from "../types/tasks.ts";
// Remove only progress fields from the comparison. A changed requirement,
// owner, plan or checklist text still invalidates a previous measurement.
export function taskRequirements(task: Task) {
	const details = taskWithDetails(task);
	const ac = details.acceptanceCriteriaItems?.map((item) => ({ ...item, checked: false }));
	const dod = details.definitionOfDoneItems?.map((item) => ({ ...item, checked: false }));
	// Preserve freeform Markdown, including requirements outside managed sections.
	let rawContent = updateStructuredSections(details.rawContent ?? "", {
		description: details.description,
		implementationPlan: details.implementationPlan,
	});
	if (ac?.length) rawContent = AcceptanceCriteriaManager.updateContent(rawContent, ac);
	if (dod?.length) rawContent = DefinitionOfDoneManager.updateContent(rawContent, dod);
	const scope = taskRevision({
		...details,
		rawContent,
		status: "",
		implementationNotes: undefined,
		finalSummary: undefined,
		fieldUpdatedAt: undefined,
		acceptanceCriteriaItems: ac,
		definitionOfDoneItems: dod,
	});
	return [task.filePath, scope];
}
