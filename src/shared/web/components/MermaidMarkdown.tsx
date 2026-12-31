import MarkdownPreview from "@uiw/react-markdown-preview";
import type { fromMarkdown } from "mdast-util-from-markdown";
import { type ComponentProps, createContext, type MouseEvent, useContext, useEffect, useMemo, useRef } from "react";
import { Link, useHref } from "react-router-dom";
import { pageLabelOf } from "../../../app/web/lib/app-pages";
import { useRecordPanelLink } from "../../../features/records/web/components/RecordProjects";
import type { PanelRecordKind } from "../../../features/records/web/lib/record-panel";
import TaskLink from "../../../features/tasks/web/components/TaskLink";
import { useRecordLinkIndices, useTaskIdIndex } from "../../../features/tasks/web/contexts/TaskIdIndexContext";
import { taskPageHref } from "../../../features/tasks/web/lib/task-links";
import { createTaskIdLinkPlugin, resolveTaskReference } from "../../../features/tasks/web/utils/task-id-links";
import { useWorkspace } from "../../../features/workspaces/web/contexts/WorkspaceContext";
import { projectPageBase, publishedBase } from "../../../features/workspaces/web/lib/workspace";
import { repeatedDocumentTitle } from "../../../infrastructure/markdown/document-title.ts";
import { useBrowserAccess } from "../contexts/BrowserAccessContext";
import { renderMermaidIn } from "../utils/mermaid";
import { literalHtml, markReadingHeadings, withoutProseComments } from "../utils/reading-markdown";

interface Props {
	source: string;
	theme?: "light" | "dark";
	omitLeadingTitle?: string;
	sectionHeadings?: ReadonlyMap<number, string>;
	/** Called with sequential checkbox index and next state. Omitting keeps checkboxes disabled. */
	onToggleCheckbox?: (index: number, checked: boolean) => void;
}

type HastNode = {
	value?: string;
	tagName?: string;
	properties?: Record<string, unknown>;
	children?: HastNode[];
};

/** Count in Markdown order. Footnotes can be omitted or reordered when converted to HTML. */
function indexTaskListItems() {
	return (tree: ReturnType<typeof fromMarkdown>) => {
		let index = 0;
		function visit(node: (typeof tree)["children"][number]) {
			if (node.type === "listItem" && typeof node.checked === "boolean") {
				node.data ??= {};
				node.data.hProperties = { ...node.data.hProperties, dataCheckboxIndex: index++ };
			}
			if ("children" in node) node.children.forEach(visit);
		}
		tree.children.forEach(visit);
	};
}

function markTaskListCheckboxIndices() {
	return (tree: HastNode) => {
		function itemText(node: HastNode): string {
			if (node.tagName === "ul" || node.tagName === "ol") return "";
			return node.value ?? node.children?.map(itemText).join("") ?? "";
		}
		function visit(node: HastNode, inheritedIndex?: unknown, inheritedLabel?: string) {
			let index = inheritedIndex;
			let label = inheritedLabel;
			if (node.tagName === "li") {
				index = node.properties?.dataCheckboxIndex;
				if (node.properties) delete node.properties.dataCheckboxIndex;
				if (index !== undefined) label = itemText(node).trim();
			}
			if (node.tagName === "input" && node.properties?.type === "checkbox" && index !== undefined) {
				node.properties.dataCheckboxIndex = index;
				if (label) node.properties.ariaLabel = label;
			}
			for (const child of node.children ?? []) visit(child, index, label);
		}
		visit(tree);
	};
}

const REHYPE_PLUGINS = [markTaskListCheckboxIndices];

/**
 * Remark plugin that switches HTML syntax off in the Markdown parser, so tag-like text such
 * as `<repo>` is always plain text and the preview shows it as written, in prose and in code alike.
 *
 * This is also what keeps HTML in Markdown files inert. The preview library turns any HTML
 * the parser reports into real elements, and its `skipHtml` option does not switch that step
 * off, so `<script>`, `<img onerror=...>` and type strings such as `Result<List<MenuItem>>`
 * must never be reported as HTML. Autolinks (`<https://example.com>`, `<user@example.com>`)
 * are separate Markdown syntax and still link.
 * Mermaid diagrams are drawn from code blocks afterwards; `renderMermaidIn` keeps HTML out of those.
 */
function treatHtmlAsText(this: { data(): object }): void {
	// The processor's shared settings, where the Markdown parser looks up its extensions.
	const settings: { micromarkExtensions?: unknown[] } = this.data();
	settings.micromarkExtensions ??= [];
	// "htmlFlow" is block-level HTML and "htmlText" is inline HTML in micromark, the parser behind remark.
	settings.micromarkExtensions.push(literalHtml);
}

// The record title is already above the document. Keep the source intact for editing.
function omitRepeatedHeading(title: string) {
	return () => (tree: ReturnType<typeof fromMarkdown>) => {
		const first = repeatedDocumentTitle(tree, title);
		if (first) {
			// The preview's later plugins still need the heading to assign unique anchor IDs.
			first.data = { ...first.data, hProperties: { ...first.data?.hProperties, "data-record-title": "true" } };
		}
	};
}

function liveLinkUrl(url: string, key: string, projectId?: string, workspaceRecords = false): string {
	const base = projectId ? projectPageBase(projectId) : workspaceRecords ? "/workspace" : "";
	const asset = /^(?:\.?\/)?(assets\/.*)$/.exec(url);
	if (asset) return `${base}/${asset[1]}`;
	if (base && key === "href" && pageLabelOf(url.split(/[?#]/, 1)[0] ?? "")) return base + url;
	if (key !== "href" || !url.startsWith("#") || typeof window === "undefined") {
		return url;
	}

	return `${window.location.pathname}${window.location.search}${url}`;
}

function publishedLinkUrl(url: string, key: string, projectId?: string, revision?: string): string {
	const asset = /^(?:\.?\/)?(assets\/.*)$/.exec(url);
	if (asset) {
		const base = projectId && projectId !== "." ? `./assets/projects/${projectId}/` : "./assets/";
		const path = base + asset[1]?.slice("assets/".length);
		if (!revision) return path;
		return path.replace(/^([^?#]+)(\?)?/, (_, name, query) => `${name}?published=${revision}${query ? "&" : ""}`);
	}
	if (key === "href" && url.startsWith("/projects/")) return "#" + url;
	if (key === "href" && url.startsWith("/workspace/")) return "#" + url.slice(10);
	if (key === "href" && /^\/(?:tasks|board|documentation|decisions|milestones|statistics)(?:[/?#]|$)/.test(url)) {
		return publishedBase(projectId) + url;
	}
	return url;
}

// The URL fragment holds the published route. A Markdown heading still scrolls within that route.
function openPublishedHeading(event: MouseEvent<HTMLDivElement>) {
	const href = (event.target as Element).closest("a[href]")?.getAttribute("href");
	if (!href?.startsWith("#") || href.startsWith("#/")) return;
	event.preventDefault();
	document.getElementById(href.slice(1))?.scrollIntoView();
}

/**
 * A link in Markdown. Recognized task, document, and decision IDs open in the right slide-over panel
 * with a Back navigation stack on plain click, while keeping real hrefs so Cmd/Ctrl+Click opens a new tab.
 */
function MarkdownLink({
	node: _node,
	"data-task-id": taskId,
	"data-record-path": recordPath,
	"data-record-kind": recordKind,
	"data-record-id": recordId,
	"data-record-project": recordProject,
	...props
}: ComponentProps<"a"> & {
	node?: unknown;
	"data-task-id"?: string;
	"data-record-path"?: string;
	"data-record-kind"?: PanelRecordKind;
	"data-record-id"?: string;
	"data-record-project"?: string;
}) {
	const index = useTaskIdIndex();
	const workspace = useWorkspace();
	const { projectId, workspaceRecords } = useBrowserAccess();
	const openPanel = useRecordPanelLink();
	const routerRoot = useHref("/");
	// Cross-project links leave the current router. A local panel could open a different record with the same ID.
	if (recordProject) {
		return workspace?.canOpenLinkedProject(recordProject) ? <a {...props} /> : <>{props.children}</>;
	}
	const task = taskId ? resolveTaskReference(index, taskId) : undefined;
	if (task) {
		const { href: _href, ...linkProps } = props;
		// The workspace's document and decision pages have no task routes: the link loads the task's own page.
		if (workspaceRecords) return <a {...linkProps} href={taskPageHref(task, projectId, workspaceRecords)} />;
		return <TaskLink {...linkProps} task={task} />;
	}
	if (recordPath) {
		if (routerRoot === "/" && (projectId || workspaceRecords)) {
			return <a {...props} />;
		}
		const { href: _href, onClick, ...linkProps } = props;
		return (
			<Link
				to={recordPath}
				{...linkProps}
				onClick={(event) => {
					onClick?.(event);
					if (recordKind && recordId) openPanel(event, recordKind, recordId);
				}}
			/>
		);
	}
	return <a {...props} />;
}

function MarkdownHeading({
	node: _node,
	"data-record-title": repeatedTitle,
	...props
}: ComponentProps<"h1"> & {
	node?: unknown;
	"data-record-title"?: string;
}) {
	if (repeatedTitle) return <span id={props.id} className="absolute scroll-mt-28" aria-hidden="true" />;
	return <h1 {...props} />;
}

const CheckboxAction = createContext<Props["onToggleCheckbox"]>(undefined);
function TaskListCheckbox({
	node: _node,
	"data-checkbox-index": rawIndex,
	...props
}: ComponentProps<"input"> & { node?: unknown; "data-checkbox-index"?: number | string }) {
	const toggle = useContext(CheckboxAction);
	if (props.type !== "checkbox" || rawIndex === undefined) return <input {...props} />;
	const index = Number(rawIndex);
	if (!Number.isInteger(index) || index < 0) return <input {...props} />;
	return (
		<input
			{...props}
			data-checkbox-index={index}
			checked={Boolean(props.checked)}
			disabled={false}
			className={
				props.className ? `${props.className} checkbox focus-ring cursor-pointer` : "checkbox focus-ring cursor-pointer"
			}
			onChange={(event) => toggle?.(index, event.target.checked)}
		/>
	);
}
const MARKDOWN_COMPONENTS = { a: MarkdownLink, h1: MarkdownHeading };
const TOGGLE_COMPONENTS = { ...MARKDOWN_COMPONENTS, input: TaskListCheckbox };

export default function MermaidMarkdown({
	source,
	theme = "light",
	omitLeadingTitle,
	sectionHeadings,
	onToggleCheckbox,
}: Props) {
	const ref = useRef<HTMLDivElement | null>(null);
	const { canWrite, projectId, workspaceRecords, snapshot } = useBrowserAccess();
	const recordLinkIndices = useRecordLinkIndices();
	// Combined sections already hid comments before measuring their heading offsets.
	const preview = useMemo(() => (sectionHeadings ? source : withoutProseComments(source)), [source, sectionHeadings]);

	const canToggle = canWrite && onToggleCheckbox !== undefined;
	const remarkPlugins = useMemo(() => {
		const links = createTaskIdLinkPlugin(recordLinkIndices);
		return [
			treatHtmlAsText,
			indexTaskListItems,
			...(sectionHeadings ? [markReadingHeadings(sectionHeadings)] : []),
			...(omitLeadingTitle ? [omitRepeatedHeading(omitLeadingTitle)] : []),
			links,
		];
	}, [omitLeadingTitle, recordLinkIndices, sectionHeadings]);
	const components = canToggle ? TOGGLE_COMPONENTS : MARKDOWN_COMPONENTS;
	const diagram = useMemo(() => ({ source, theme, omitLeadingTitle }), [source, theme, omitLeadingTitle]);
	useEffect(() => {
		if (!ref.current) return;

		// Render mermaid diagrams after the markdown has been rendered
		// Use requestAnimationFrame to ensure MDEditor has finished rendering
		const frameId = requestAnimationFrame(() => {
			if (ref.current) {
				void renderMermaidIn(ref.current, diagram.theme);
			}
		});

		return () => cancelAnimationFrame(frameId);
	}, [diagram]);

	return (
		<div key={theme} ref={ref} className="wmde-markdown" onClickCapture={canWrite ? undefined : openPublishedHeading}>
			<CheckboxAction.Provider value={onToggleCheckbox}>
				<MarkdownPreview
					key={source}
					source={preview}
					urlTransform={
						canWrite
							? (url, key) => liveLinkUrl(url, key, projectId, workspaceRecords)
							: (url, key) => publishedLinkUrl(url, key, projectId, snapshot?.revision)
					}
					remarkPlugins={remarkPlugins}
					rehypePlugins={REHYPE_PLUGINS}
					components={components}
				/>
			</CheckboxAction.Provider>
		</div>
	);
}
