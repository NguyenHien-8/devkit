import { DEFAULT_DECISION_STATUSES } from "../../../shared/constants/index.ts";
import type { DevKitConfig } from "../../settings/types/settings.ts";

/** The ordered status choices, including the defaults for projects without a configured list. */
export function getDecisionStatusValues(config?: Pick<DevKitConfig, "decisionStatuses"> | null): string[] {
	return config?.decisionStatuses?.length ? config.decisionStatuses : [...DEFAULT_DECISION_STATUSES];
}
