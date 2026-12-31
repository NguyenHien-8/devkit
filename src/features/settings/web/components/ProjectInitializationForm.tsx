import type React from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { relativeProjectDirectory as normalizeRelativeDevKitDirectory } from "../../../../../shared/text.ts";
import { DEFAULT_INIT_CONFIG } from "../../../../shared/constants/index.ts";
import { Button, INPUT_FIELD } from "../../../../shared/web/components/ui";
import { useBrowserAccess } from "../../../../shared/web/contexts/BrowserAccessContext";
import { useI18n } from "../../../../shared/web/contexts/I18nContext";
import InitializationAdvancedSettings, {
	type AdvancedInitConfig,
	type ConfigLocationChoice,
	type DevKitDirectoryChoice,
} from "./InitializationAdvancedSettings";

interface ProjectInitializationFormProps {
	onInitialized: () => void;
	onBusy?: (busy: boolean) => void;
}

const INITIAL_ADVANCED_CONFIG: AdvancedInitConfig = {
	checkActiveBranches: DEFAULT_INIT_CONFIG.checkActiveBranches,
	remoteOperations: DEFAULT_INIT_CONFIG.remoteOperations,
	activeBranchDays: DEFAULT_INIT_CONFIG.activeBranchDays,
	bypassGitHooks: DEFAULT_INIT_CONFIG.bypassGitHooks,
	autoCommit: DEFAULT_INIT_CONFIG.autoCommit,
	zeroPaddedIds: DEFAULT_INIT_CONFIG.zeroPaddedIds ?? null,
	taskPrefix: "",
	defaultPort: DEFAULT_INIT_CONFIG.defaultPort,
	autoOpenBrowser: DEFAULT_INIT_CONFIG.autoOpenBrowser,
};

const ProjectInitializationForm: React.FC<ProjectInitializationFormProps> = ({ onInitialized, onBusy }) => {
	const { apiClient } = useBrowserAccess();
	const { t } = useI18n();

	const [projectName, setProjectName] = useState("");
	const [projectPath, setProjectPath] = useState<string | null>(null);
	const userEditedProjectName = useRef(false);

	const [showAdvanced, setShowAdvanced] = useState(false);
	const [devkitDirectorySource, setDevKitDirectorySource] = useState<DevKitDirectoryChoice>("devkit");
	const [devkitDirectory, setDevKitDirectory] = useState("devkit");
	const [configLocation, setConfigLocation] = useState<ConfigLocationChoice>("folder");
	const [advancedConfig, setAdvancedConfig] = useState<AdvancedInitConfig>(INITIAL_ADVANCED_CONFIG);

	const [isInitializing, setIsInitializing] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const loadFailure = useEffectEvent(() => setError(t("init.failedToInitialize")));
	useEffect(() => {
		let active = true;
		const loadDefaults = async () => {
			try {
				const status = await apiClient.checkStatus();
				if (!active || status.initialized) return;
				setProjectPath(status.projectPath || null);
				if (!userEditedProjectName.current) setProjectName(status.defaultProjectName);
				const suggestedSource = status.devkitDirectorySource ?? "devkit";
				const suggestedDirectory = status.devkitDirectory ?? "devkit";
				setDevKitDirectorySource(suggestedSource);
				setDevKitDirectory(suggestedDirectory);
				setConfigLocation(status.configLocation ?? (suggestedSource === "custom" ? "root" : "folder"));
			} catch {
				if (active) loadFailure();
			}
		};
		void loadDefaults();
		return () => {
			active = false;
		};
	}, [apiClient]);

	const handleDirectorySourceChange = (choice: DevKitDirectoryChoice) => {
		setDevKitDirectorySource(choice);
		if (choice !== "custom") setDevKitDirectory(choice);
	};

	const isCustomDirValid =
		devkitDirectorySource !== "custom" || normalizeRelativeDevKitDirectory(devkitDirectory) !== null;
	const isAdvancedCustomized = JSON.stringify(advancedConfig) !== JSON.stringify(INITIAL_ADVANCED_CONFIG);
	const canSubmit = !!projectPath && projectName.trim().length > 0 && isCustomDirValid && !isInitializing;

	const handleInitialize = async (event: React.FormEvent) => {
		event.preventDefault();
		if (!projectName.trim()) {
			setError(t("init.projectNameRequired"));
			return;
		}
		if (!isCustomDirValid) return;

		if (!canSubmit) return;
		onBusy?.(true);
		setIsInitializing(true);
		setError(null);

		try {
			const normalizedDevKitDirectory =
				devkitDirectorySource === "custom"
					? (normalizeRelativeDevKitDirectory(devkitDirectory) ?? devkitDirectory)
					: devkitDirectory;
			await apiClient.initializeProject({
				projectName: projectName.trim(),
				devkitDirectory: normalizedDevKitDirectory,
				devkitDirectorySource,
				configLocation: devkitDirectorySource === "custom" ? "root" : configLocation,
				advancedConfig: isAdvancedCustomized
					? {
							...advancedConfig,
							zeroPaddedIds: advancedConfig.zeroPaddedIds || undefined,
							taskPrefix: advancedConfig.taskPrefix || undefined,
						}
					: undefined,
			});
			onInitialized();
		} catch (err) {
			setError(err instanceof Error ? err.message : t("init.failedToInitialize"));
			onBusy?.(false);
			setIsInitializing(false);
		}
	};

	const handleProjectNameChange = (event: React.ChangeEvent<HTMLInputElement>) => {
		userEditedProjectName.current = true;
		setProjectName(event.target.value);
		if (error) setError(null);
	};

	const toggleAdvanced = () => setShowAdvanced((open) => !open);

	const submitLabel = isInitializing ? t("init.initializing") : t("init.initializeProject");

	const projectFields = (
		<div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,1fr)]">
			<div className="space-y-1.5">
				<label htmlFor="initProjectName" className="block text-[13px] font-medium text-ink-2">
					{t("init.projectNameHeading")}
				</label>
				<input
					id="initProjectName"
					type="text"
					value={projectName}
					onChange={handleProjectNameChange}
					placeholder={t("init.projectNamePlaceholder")}
					className={INPUT_FIELD}
					ref={focusProjectName}
				/>
			</div>
			<div className="space-y-1">
				<label htmlFor="initTaskPrefix" className="block text-[13px] font-medium text-ink-2">
					{t("init.taskPrefix")}
				</label>
				<input
					id="initTaskPrefix"
					type="text"
					value={advancedConfig.taskPrefix}
					onChange={(e) =>
						setAdvancedConfig({ ...advancedConfig, taskPrefix: e.target.value.replace(/[^a-zA-Z]/g, "") })
					}
					placeholder="task"
					className={`${INPUT_FIELD} w-28 font-mono text-xs`}
				/>
				<p className="text-[11.5px] text-ink-3">{t("init.taskPrefixDesc")}</p>
			</div>
		</div>
	);

	return (
		<form onSubmit={handleInitialize} className="space-y-5">
			<div className="space-y-1">
				<h2 id="operation-title" className="text-lg font-semibold tracking-tight text-ink">
					{t("init.title")}
				</h2>
				{projectPath && (
					<p className="break-all font-mono text-xs text-ink-3" title={projectPath}>
						{projectPath}
					</p>
				)}
			</div>

			{error && (
				<div
					role="alert"
					className="rounded-control border border-blocked bg-blocked-bg px-3 py-2 text-[13px] text-blocked"
				>
					{error}
				</div>
			)}

			{projectFields}

			<InitializationAdvancedSettings
				isOpen={showAdvanced}
				onToggle={toggleAdvanced}
				devkitDirectorySource={devkitDirectorySource}
				onDevKitDirectorySourceChange={handleDirectorySourceChange}
				devkitDirectory={devkitDirectory}
				onDevKitDirectoryChange={setDevKitDirectory}
				configLocation={configLocation}
				onConfigLocationChange={setConfigLocation}
				advancedConfig={advancedConfig}
				onAdvancedConfigChange={setAdvancedConfig}
			/>

			<div className="flex items-center justify-end border-t border-line-soft pt-4">
				<Button type="submit" variant="primary" loading={isInitializing} disabled={!canSubmit}>
					{submitLabel}
				</Button>
			</div>
		</form>
	);
};

export default ProjectInitializationForm;

function focusProjectName(node: HTMLInputElement | null) {
	node?.focus();
}
