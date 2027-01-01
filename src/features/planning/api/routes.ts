import type { Core } from "../../../app/devkit.ts";
import type { PlanKind } from "../domain/records.ts";
import { inspectPlan, listPlans, milestonePlan } from "../services/planning.ts";

// Mounted by the selected live project. Static publication has no planning endpoint.
export function planningRoutes(core: Core) {
	async function read(operation: () => Promise<unknown>) {
		try {
			return Response.json(await operation());
		} catch {
			return Response.json(
				{ error: "Planning record unavailable. Check the owner, ID and record integrity." },
				{ status: 409 },
			);
		}
	}
	function list(kind: PlanKind) {
		return {
			GET: (req: Request) => {
				const q = new URL(req.url).searchParams;
				return read(() =>
					listPlans(core, kind, { query: q.get("query") ?? undefined, archived: q.get("archived") === "true" }),
				);
			},
		};
	}
	function view(kind: PlanKind | "milestone") {
		return {
			GET: (req: Request & { params: { id: string } }) =>
				read(async () =>
					kind === "milestone" ? milestonePlan(core, req.params.id) : inspectPlan(core, kind, req.params.id),
				),
		};
	}
	return {
		"/api/roadmaps": list("roadmap"),
		"/api/roadmaps/:id": view("roadmap"),
		"/api/specifications": list("specification"),
		"/api/specifications/:id": view("specification"),
		"/api/milestones/:id/plan": view("milestone"),
	};
}
