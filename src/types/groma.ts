export interface GromaReference {
	id: string;
	kind: "actor" | "system" | "container" | "component";
}

export interface GromaProjectLink {
	devkitId: string;
	gromaKey: string;
}

export interface GromaStatusResponse {
	engineVersion: string;
	architectureInitialized: boolean;
	/** The displayed project's key in the workspace viewer's /projects/ route. */
	mountKey?: string;
	/** Descendant keys are local to the displayed map. */
	projectLinks?: GromaProjectLink[];
	running: boolean;
}
