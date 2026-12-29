import { box, list, markdownview } from "neo-neo-bblessed";
import { ActionBar, createInlineActionStrip } from "../../../shared/tui/components/action-bar.ts";
import { getTuiTheme, ROUNDED_BORDER } from "../../../shared/tui/theme.ts";
import {
	addScrollKeys,
	type BoxInterface,
	type ListInterface,
	type MarkdownViewInterface,
} from "../../../shared/tui/tui.ts";
import type { MountedTabController, ScopedKeyBinder, ShellTabContext } from "../../../shared/tui/views/view-types.ts";

const layouts = {
	docs: [" Docs ", " Document Reader ", 40],
	decisions: [" Decisions ", " Decision Record ", 40],
	drafts: [" Drafts ", " Draft Preview ", 44],
} as const;

export function createRecordPanes(ctx: ShellTabContext, tab: keyof typeof layouts) {
	const theme = getTuiTheme();
	const [listLabel, readerLabel, width] = layouts[tab];
	const leftPane = box({
		parent: ctx.viewport,
		top: 0,
		left: 0,
		width: `${width}%`,
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: listLabel,
		style: { bg: "default", border: { fg: theme.borderFocus } },
	}) as BoxInterface;

	const rightPane = box({
		parent: ctx.viewport,
		top: 0,
		left: `${width}%`,
		width: `${100 - width}%`,
		height: "100%-1",
		border: ROUNDED_BORDER,
		label: readerLabel,
		style: { bg: "default", border: { fg: theme.borderMuted } },
	}) as BoxInterface;

	const filterStrip = createInlineActionStrip({
		parent: leftPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const recordList = list({
		parent: leftPane,
		top: 1,
		left: 1,
		width: "100%-4",
		height: "100%-3",
		items: [],
		keys: true,
		vi: true,
		mouse: true,
		tags: true,
		scrollable: true,
		style: { bg: "default", selected: { inverse: true, bold: true } },
	}) as ListInterface;

	const actionStrip = createInlineActionStrip({
		parent: rightPane,
		top: 0,
		left: 1,
		right: 1,
	});

	const reader = markdownview({
		parent: rightPane,
		top: 1,
		left: 1,
		right: 1,
		bottom: 0,
		markdown: "",
		...(tab === "drafts"
			? { style: { bg: "default", fg: "default" } }
			: {
					scrollbar: { ch: " ", inverse: true },
					style: { bg: "default", fg: "default", scrollbar: { bg: theme.borderMuted } },
				}),
	}) as MarkdownViewInterface;
	addScrollKeys(reader, ctx.screen);

	const actionBar = new ActionBar({
		parent: ctx.viewport,
		screen: ctx.screen,
		onLayoutChange: (h) => {
			leftPane.height = `100%-${h}`;
			rightPane.height = `100%-${h}`;
		},
	});
	let generation = 0;
	return {
		leftPane,
		filterStrip,
		recordList,
		actionStrip,
		reader,
		actionBar,
		beginLoad() {
			const version = ++generation;
			return () => version === generation;
		},
		mount(
			keys: ScopedKeyBinder,
			isModalActive: MountedTabController["isModalActive"],
			unsubscribe?: () => void,
		): MountedTabController {
			recordList.focus();
			return {
				isModalActive,
				focus: () => recordList.focus(),
				onResize: () => actionBar.refresh(),
				destroy() {
					unsubscribe?.();
					generation++;
					keys.unbindAll();
					for (const widget of [actionBar, filterStrip, actionStrip, reader, recordList, leftPane, rightPane])
						widget.destroy();
				},
			};
		},
	};
}
