import { afterEach, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import BrowserFrame from "../../src/app/web/components/BrowserFrame.tsx";
import SideNavigation from "../../src/app/web/components/SideNavigation.tsx";
import QualityPage from "../../src/features/code-quality/web/QualityPage";
import { RecordFilterTabs, RecordIndexHeader } from "../../src/features/records/web/components/RecordPage.tsx";
import Modal from "../../src/shared/web/components/Modal.tsx";
import { NewButton, PageHeader } from "../../src/shared/web/components/PageHeader.tsx";
import {
	ArchiveBoxIcon,
	Button,
	CloseIcon,
	Collapsible,
	Drawer,
	IconButton,
	SegmentedControl,
	SelectPopover,
} from "../../src/shared/web/components/ui/index.ts";
import { I18nProvider } from "../../src/shared/web/contexts/I18nContext.tsx";
import { ThemeProvider } from "../../src/shared/web/contexts/ThemeContext.tsx";
import {
	formatStoredDateForCompactDisplay,
	formatStoredDateForDisplay,
} from "../../src/shared/web/utils/date-display.ts";
import { required } from "../support/required.ts";

let activeRoot: Root | null = null;
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalEvent = globalThis.Event;
const originalCustomEvent = globalThis.CustomEvent;
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

afterEach(() => {
	if (activeRoot) {
		act(() => activeRoot?.unmount());
		activeRoot = null;
	}
	globalThis.window = originalWindow;
	globalThis.document = originalDocument;
	globalThis.Event = originalEvent;
	globalThis.CustomEvent = originalCustomEvent;
	if (originalLocalStorage) Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
	else Reflect.deleteProperty(globalThis, "localStorage");
});

function installDom(narrowScreen: boolean) {
	const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
		url: "http://localhost/",
	});
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	globalThis.Event = dom.window.Event;
	globalThis.CustomEvent = dom.window.CustomEvent;
	globalThis.localStorage = dom.window.localStorage;
	globalThis.localStorage.setItem("devkit-theme", "dark");

	dom.window.matchMedia = ((query: string) =>
		({
			matches: narrowScreen && query.includes("64rem"),
			media: query,
			onchange: null,
			addListener: () => {},
			removeListener: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
			dispatchEvent: () => false,
		}) as MediaQueryList) as typeof window.matchMedia;

	dom.window.HTMLDialogElement.prototype.showModal = function () {
		this.open = true;
	};
	dom.window.HTMLDialogElement.prototype.close = function () {
		this.open = false;
	};

	return required(dom.window.document.getElementById("root"));
}

it("keeps shell icon buttons on the 32px SVG IconButton scale and aligns header secondary actions with NewButton", async () => {
	const container = installDom(true);
	activeRoot = createRoot(container);

	await act(async () => {
		activeRoot?.render(
			<MemoryRouter>
				<I18nProvider>
					<ThemeProvider>
						<BrowserFrame navigation={(drawer) => <SideNavigation {...drawer} />}>
							<PageHeader title="Overview">
								<div className="flex items-center gap-2">
									<Button variant="secondary" leadingIcon={<ArchiveBoxIcon />} onClick={() => {}}>
										Clean up old tasks
									</Button>
									<NewButton label="New task" onClick={() => {}} />
								</div>
							</PageHeader>
						</BrowserFrame>
					</ThemeProvider>
				</I18nProvider>
			</MemoryRouter>,
		);
	});

	const openMenuBtn = required(container.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]'));
	const closeMenuBtn = required(
		container.querySelector<HTMLButtonElement>('button[aria-label="Close navigation menu"]'),
	);
	expect(openMenuBtn.className).toContain("size-8");
	expect(openMenuBtn.className).not.toContain("size-11");
	expect(openMenuBtn.querySelector("svg")).toBeTruthy();

	expect(closeMenuBtn.className).toContain("size-8");
	expect(closeMenuBtn.className).not.toContain("size-11");
	expect(closeMenuBtn.querySelector("svg")).toBeTruthy();
	expect(closeMenuBtn.textContent?.trim()).toBe("");

	const headerButtons = [...container.querySelectorAll<HTMLButtonElement>("header button")].filter((btn) =>
		["Clean up old tasks", "New task"].some((label) => (btn.textContent ?? "").includes(label)),
	);
	expect(headerButtons).toHaveLength(2);
	for (const button of headerButtons) {
		expect(button.className).toContain("h-8");
		expect(button.className).toContain("border");
		expect(button.className).toContain("rounded-control");
	}
	expect(headerButtons[0]?.className).toContain("dark:bg-surface-2");
	expect(headerButtons[1]?.className).toContain("dark:bg-clip-padding");
});

it("drives RecordFilterTabs through SegmentedControl and renders Modal close via IconButton", async () => {
	const container = installDom(false);
	activeRoot = createRoot(container);

	await act(async () => {
		activeRoot?.render(<Harness />);
	});

	const group = required(container.querySelector('[role="group"][aria-label="Record state"]'));
	const [activeTab, archivedTab] = [...group.querySelectorAll<HTMLButtonElement>("button")];
	expect(activeTab?.getAttribute("aria-pressed")).toBe("true");
	expect(archivedTab?.getAttribute("aria-pressed")).toBe("false");

	await act(async () => {
		archivedTab?.click();
	});
	expect(activeTab?.getAttribute("aria-pressed")).toBe("false");
	expect(archivedTab?.getAttribute("aria-pressed")).toBe("true");

	const createLink = required(container.querySelector<HTMLAnchorElement>('a[href="/documentation/new"]'));
	expect(createLink.className).toContain("h-8");

	const closeModalBtn = required(container.querySelector<HTMLButtonElement>('button[aria-label="Close modal"]'));
	expect(closeModalBtn.className).toContain("size-8");
	expect(closeModalBtn.querySelector("svg")).toBeTruthy();
	await act(async () => {
		closeModalBtn.click();
	});
	expect(container.querySelector('[role="dialog"]')).toBeNull();
});

it("renders animated loading spinners and prevents duplicate activation across Button, IconButton, and SelectPopover", async () => {
	const container = installDom(false);
	activeRoot = createRoot(container);
	let buttonClicks = 0;
	let iconClicks = 0;

	await act(async () => {
		activeRoot?.render(
			<div>
				<Button
					variant="primary"
					loading
					leadingIcon={<ArchiveBoxIcon />}
					onClick={() => {
						buttonClicks += 1;
					}}
				>
					Saving
				</Button>
				<IconButton
					label="Close drawer"
					loading
					onClick={() => {
						iconClicks += 1;
					}}
				>
					<CloseIcon />
				</IconButton>
				<SelectPopover
					label="Task status"
					value="In Progress"
					saving
					showCaret
					choices={[
						{ value: "To Do", label: "To Do" },
						{ value: "In Progress", label: "In Progress" },
					]}
					onChange={() => {}}
				/>
			</div>,
		);
	});

	const saveBtn = required(
		[...container.querySelectorAll<HTMLButtonElement>("button")].find((btn) =>
			(btn.textContent ?? "").includes("Saving"),
		),
	);
	expect(saveBtn.disabled).toBe(true);
	expect(saveBtn.getAttribute("aria-busy")).toBe("true");
	expect(saveBtn.getAttribute("data-loading")).toBe("true");
	expect(saveBtn.querySelector('svg[class~="motion-safe:animate-spin"]')).toBeTruthy();

	const closeBtn = required(container.querySelector<HTMLButtonElement>('button[aria-label="Close drawer"]'));
	expect(closeBtn.disabled).toBe(true);
	expect(closeBtn.getAttribute("aria-busy")).toBe("true");
	expect(closeBtn.querySelector('svg[class~="motion-safe:animate-spin"]')).toBeTruthy();

	const selectTrigger = required(container.querySelector<HTMLButtonElement>('button[role="combobox"]'));
	expect(selectTrigger.getAttribute("aria-busy")).toBe("true");
	expect(selectTrigger.getAttribute("aria-disabled")).toBe("true");
	expect(selectTrigger.querySelector('svg[class~="motion-safe:animate-spin"]')).toBeTruthy();

	await act(async () => {
		saveBtn.click();
		closeBtn.click();
		selectTrigger.click();
	});
	expect(buttonClicks).toBe(0);
	expect(iconClicks).toBe(0);
	expect(container.querySelector('[role="listbox"]')).toBeNull();
});

it("keeps Drawer and Collapsible mounted during CSS exit animations and unmounts synchronously under prefers-reduced-motion", async () => {
	const container = installDom(false);
	let reducedMotion = false;
	window.matchMedia = ((query: string) =>
		({
			matches: reducedMotion && query.includes("prefers-reduced-motion"),
			media: query,
			onchange: null,
			addListener: () => {},
			removeListener: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
			dispatchEvent: () => false,
		}) as MediaQueryList) as typeof window.matchMedia;

	class FakeAnimationEvent extends window.Event {
		animationName = "ui-exit";
	}
	(window as unknown as { AnimationEvent?: typeof Event }).AnimationEvent = FakeAnimationEvent;

	const baseGetComputedStyle = window.getComputedStyle.bind(window);
	window.getComputedStyle = ((element: Element) => {
		const computed = baseGetComputedStyle(element);
		const animName =
			element.getAttribute("data-state") === "closed" &&
			(element.classList.contains("ui-sheet-right") || element.classList.contains("ui-collapsible"))
				? "ui-exit"
				: "none";
		return new Proxy(computed, {
			get(target, prop) {
				if (prop === "animationName") return animName;
				const value = Reflect.get(target, prop);
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
	}) as typeof window.getComputedStyle;

	activeRoot = createRoot(container);

	await act(async () => {
		activeRoot?.render(<DrawerHarness open />);
	});

	const drawerEl = required(container.querySelector<HTMLElement>('aside[aria-label="Decision review"]'));
	expect(drawerEl.getAttribute("data-state")).toBe("open");
	expect((container.textContent ?? "").includes("Collapsible draft row")).toBe(true);

	await act(async () => {
		activeRoot?.render(<DrawerHarness open={false} />);
	});

	const exitingDrawer = required(container.querySelector<HTMLElement>('aside[aria-label="Decision review"]'));
	const exitingCollapsible = required(container.querySelector<HTMLElement>(".ui-collapsible"));
	expect(exitingDrawer).toBeTruthy();
	expect(exitingDrawer.getAttribute("data-state")).toBe("closed");
	expect(exitingCollapsible.getAttribute("data-state")).toBe("closed");

	await act(async () => {
		const cancelled = new FakeAnimationEvent("animationcancel", { bubbles: true });
		cancelled.animationName = "ui-enter";
		exitingDrawer.dispatchEvent(cancelled);
	});
	expect(exitingDrawer.isConnected).toBe(true);
	await act(async () => {
		exitingDrawer.dispatchEvent(new FakeAnimationEvent("animationend", { bubbles: true }));
		exitingCollapsible.dispatchEvent(new FakeAnimationEvent("animationend", { bubbles: true }));
	});

	expect(container.querySelector('aside[aria-label="Decision review"]')).toBeNull();
	expect(container.querySelector(".ui-collapsible")).toBeNull();

	reducedMotion = true;
	await act(async () => {
		activeRoot?.render(<DrawerHarness open />);
	});
	expect(container.querySelector('aside[aria-label="Decision review"]')).toBeTruthy();

	await act(async () => {
		activeRoot?.render(<DrawerHarness open={false} />);
	});
	expect(container.querySelector('aside[aria-label="Decision review"]')).toBeNull();
	expect(container.querySelector(".ui-collapsible")).toBeNull();
});

it("positions SegmentedControl thumb without animation on mount and enables glide animation when switching options", async () => {
	const container = installDom(false);
	class InitialFiringResizeObserver {
		private readonly callback: ResizeObserverCallback;
		constructor(callback: ResizeObserverCallback) {
			this.callback = callback;
		}
		observe() {
			// Real browsers fire ResizeObserver once when observe() is called; that initial tick must not clobber data-animate.
			this.callback([], this as unknown as ResizeObserver);
		}
		unobserve() {}
		disconnect() {}
	}
	const prevResizeObserver = globalThis.ResizeObserver;
	globalThis.ResizeObserver = InitialFiringResizeObserver as unknown as typeof ResizeObserver;

	Object.defineProperty(window.HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 84 });
	Object.defineProperty(window.HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 28 });
	Object.defineProperty(window.HTMLElement.prototype, "offsetTop", { configurable: true, get: () => 2 });
	Object.defineProperty(window.HTMLElement.prototype, "offsetLeft", {
		configurable: true,
		get(this: HTMLElement) {
			return (this.textContent ?? "").includes("List") ? 90 : 2;
		},
	});

	activeRoot = createRoot(container);

	try {
		await act(async () => {
			activeRoot?.render(<SwitchHarness />);
		});

		const thumb = required(container.querySelector<HTMLElement>('[data-segmented-thumb="true"]'));
		expect(thumb).toBeTruthy();
		expect(thumb.getAttribute("data-animate")).toBe("false");
		expect(thumb.style.transform).toContain("translate3d(2px, 2px");

		const listBtn = required(
			[...container.querySelectorAll<HTMLButtonElement>("button")].find((btn) => btn.textContent === "List"),
		);
		await act(async () => {
			listBtn.click();
		});

		const movedThumb = required(container.querySelector<HTMLElement>('[data-segmented-thumb="true"]'));
		expect(movedThumb.getAttribute("data-animate")).toBe("true");
		expect(movedThumb.style.transform).toContain("translate3d(90px, 2px");
	} finally {
		globalThis.ResizeObserver = prevResizeObserver;
		Reflect.deleteProperty(window.HTMLElement.prototype, "offsetWidth");
		Reflect.deleteProperty(window.HTMLElement.prototype, "offsetHeight");
		Reflect.deleteProperty(window.HTMLElement.prototype, "offsetTop");
		Reflect.deleteProperty(window.HTMLElement.prototype, "offsetLeft");
	}
});

function Harness() {
	const [filter, setFilter] = useState("active");
	const [open, setOpen] = useState(true);
	return (
		<MemoryRouter>
			<I18nProvider>
				<RecordIndexHeader
					title="Docs"
					count={4}
					filter={
						<RecordFilterTabs
							label="Record state"
							options={[
								{ value: "active", label: "Active" },
								{ value: "archived", label: "Archived" },
							]}
							value={filter}
							onChange={setFilter}
						/>
					}
					search={{ label: "Search docs", value: "", onChange: () => {} }}
					create={{ label: "New doc", to: "/documentation/new" }}
				/>
				<Modal isOpen={open} onClose={() => setOpen(false)} title="Confirm">
					<p>Body</p>
				</Modal>
			</I18nProvider>
		</MemoryRouter>
	);
}

function DrawerHarness({ open }: { open: boolean }) {
	return (
		<div>
			<Drawer open={open} onClose={() => {}} label="Decision review">
				<p>Drawer content</p>
			</Drawer>
			<Collapsible open={open}>
				<p>Collapsible draft row</p>
			</Collapsible>
		</div>
	);
}

function SwitchHarness() {
	const [mode, setMode] = useState<"board" | "list">("board");
	return (
		<SegmentedControl
			label="View layout"
			value={mode}
			onChange={setMode}
			options={[
				{ value: "board", label: "Board" },
				{ value: "list", label: "List" },
			]}
		/>
	);
}

it("keeps the coverage toolbar mounted during grouping and state changes and ignores late results", async () => {
	const container = installDom(false);
	activeRoot = createRoot(container);
	const original = globalThis.fetch;
	const first = Promise.withResolvers<Response>();
	const second = Promise.withResolvers<Response>();
	let refuse = false;
	const result = (files: number) =>
		Response.json({
			schemaVersion: 1,
			view: "coverage",
			history: [],
			choices: { branches: [], revisions: [], profiles: [], providers: [], packages: [] },
			packages: [],
			dirty: true,
			current: {
				revision: "abc",
				providers: [],
				snapshot: "s1",
				status: "complete",
				trust: "unverified",
				limitations: ["ignored-paths"],
			},
			trend: [
				[10, 80],
				[6, null],
				[2, 50],
				[0, 0],
			].map(([hour, percent]) => ({
				id: "s" + hour,
				revision: hour ? "abcdef" : undefined,
				at: new Date(Number(hour) * 3600000).toISOString(),
				percent,
			})),
			metrics: [],
			limit: 20,
			breakdown: {
				total: 0,
				rows: [],
				suggestions: [],
				chart: [{ name: "core.ts", hit: 1, found: 2, percent: 50, folder: false, children: [] }],
				subtotal: { files, hit: 1, found: 2, counts: { partial: 1 }, percent: 50 },
			},
		});
	const requests: string[] = [];
	globalThis.fetch = Object.assign(async (input: RequestInfo | URL) => {
		const url = new URL(String(input), "http://localhost");
		requests.push(url.search);
		if (refuse) return new Response(null, { status: 500 });
		if (url.searchParams.has("days"))
			return Response.json({
				schemaVersion: 1,
				view: "empty",
				history: [],
				choices: { branches: [], revisions: [], profiles: [], providers: [], packages: [] },
			});
		if (url.searchParams.has("state")) return (await second.promise).clone();
		if (url.searchParams.has("group")) return first.promise;
		return result(3);
	}, original);
	try {
		await act(async () => {
			activeRoot?.render(
				<MemoryRouter initialEntries={["/quality"]}>
					<I18nProvider>
						<QualityPage />
					</I18nProvider>
				</MemoryRouter>,
			);
		});
		const history = required(container.querySelector(".dq-coverage-history"));
		expect(history.querySelector("a")?.getAttribute("aria-label")).toEndWith("0.00%");
		expect(history.querySelectorAll("line")).toHaveLength(1);
		const points = [...history.querySelectorAll("a circle:first-child")].map((p) => Number(p.getAttribute("cx")));
		const [x0 = 0, x1 = 0, x2 = 0] = points;
		expect(points).toHaveLength(3);
		expect((x1 - x0) / (x2 - x0)).toBeCloseTo(0.2);
		expect(history.querySelector("a")?.getAttribute("href")).toContain("snapshot=s0");
		for (const mode of ["Grid", "Icicle", "Sunburst"]) {
			const button = required([...container.querySelectorAll("button")].find((b) => b.textContent === mode));
			await act(async () => button.click());
			expect(container.querySelector(".dq-plot a")?.getAttribute("href")).toContain("file=core.ts");
			expect(container.querySelector(mode === "Sunburst" ? ".dq-total" : ".dq-tile-label")?.textContent).toBe(
				mode === "Sunburst" ? "50.00%" : "core.ts",
			);
		}
		const files = required([...container.querySelectorAll("button")].find((b) => b.textContent === "File list"));
		const state = required(container.querySelector<HTMLButtonElement>("[role=combobox][aria-label=State]"));
		expect(container.querySelector(".dq-crumbs")).toBeNull();
		await act(async () => files.click());
		expect(files.isConnected).toBe(true);
		expect(files.getAttribute("aria-pressed")).toBe("true");
		expect(container.querySelector(".dq-scroll[inert]")).toBeTruthy();
		await act(async () => state.click());
		const covered = required(
			[...container.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent === "covered"),
		);
		await act(async () => covered.click());
		expect(requests.at(-1)).toBe("?group=file&state=covered");
		expect(state.isConnected).toBe(true);
		await act(async () => second.resolve(result(1)));
		await act(async () => first.resolve(result(2)));
		expect(container.querySelector("tfoot")?.textContent).toContain("Subtotal · 1 files");
		expect(container.querySelector(".dq-scroll[inert]")).toBeNull();
		expect(state.dataset.value).toBe("covered");
		expect(container.querySelector('[aria-label="Clear filters"]')).toBeNull();
		const reload = required(container.querySelector<HTMLButtonElement>('[aria-label="Reload measurements"]'));
		expect(reload.previousElementSibling?.getAttribute("aria-controls")).toBe("quality-filters");
		const evidence = required(container.querySelector("details"));
		expect(evidence.querySelector("summary")?.textContent).toMatch(/unverified/i);
		expect(evidence.querySelector("summary")?.textContent).toContain("Working tree");
		expect(evidence.textContent).toContain("ignored-paths");
		const runs = requests.length;
		await act(async () => reload.click());
		expect(requests).toHaveLength(runs + 1);
		expect(container.querySelector('[role="alert"]')).toBeNull();
		expect(requests.at(-1)).toBe("?group=file&state=covered");
		const period = () => required(container.querySelector<HTMLButtonElement>("[role=combobox][aria-label=Period]"));
		await act(async () => period().click());
		await act(async () => required(container.querySelector<HTMLElement>('[role=option][data-value="7"]')).click());
		expect(container.querySelector("table")).toBeNull();
		expect(period().dataset.value).toBe("7");
		await act(async () => period().click());
		await act(async () => required(container.querySelector<HTMLElement>('[role=option][data-value=""]')).click());
		expect(requests.at(-1)).toBe("?group=file&state=covered");
		const previous = required(container.querySelector("table"));
		refuse = true;
		await act(async () =>
			required(container.querySelector<HTMLButtonElement>('[aria-label="Reload measurements"]')).click(),
		);
		expect(previous.isConnected).toBe(true);
		expect(container.querySelector('[role="alert"]')?.textContent).toContain("Showing previous results");
	} finally {
		globalThis.fetch = original;
	}
});
it("shows only relevant quality actions and preserves typed values and inherited gates in configuration", async () => {
	const container = installDom(false);
	activeRoot = createRoot(container);
	const original = globalThis.fetch;
	const common = {
		schemaVersion: 1,
		history: [],
		choices: { branches: [], profiles: [], revisions: [], providers: [], packages: ["core"] },
	};
	globalThis.fetch = Object.assign(async (input: RequestInfo | URL) => {
		const view = new URL(String(input), "http://localhost").searchParams.get("view");
		if (view === "providers") return Response.json({ ...common, view, providers: [] });
		if (view !== "configuration") return Response.json({ ...common, view: "empty" });
		return Response.json({
			...common,
			view,
			policy: { modules: { src: "core" } },
			policies: {
				profiles: ["strict"],
				profile: "strict",
				name: "measured",
				rules: { maxTodo: 0, completeReports: false, requiredScopes: ["web", "core"] },
				gates: [
					{
						id: "lost-lines",
						origin: "repository",
						metric: "lines",
						kind: "losses",
						threshold: 0,
						severity: "blocking",
					},
				],
			},
		});
	}, original);
	try {
		await act(async () =>
			activeRoot?.render(
				<MemoryRouter initialEntries={["/quality?view=configuration&package=core"]}>
					<I18nProvider>
						<QualityPage />
					</I18nProvider>
				</MemoryRouter>,
			),
		);
		const filter = () => container.querySelector<HTMLButtonElement>('[aria-controls="quality-filters"]');
		const switchTab = async (name: string) => {
			const button = required(
				[...container.querySelectorAll<HTMLButtonElement>("nav button")].find((b) => b.textContent === name),
			);
			await act(async () => button.click());
		};
		expect(filter()).toBeNull();
		expect(container.querySelector('[aria-label="Reload measurements"]')).toBeNull();
		expect(container.querySelector('[aria-label="Policy profile"]')?.textContent).toContain("strict");
		expect(container.querySelector("dl")?.textContent).toContain("false");
		expect(container.querySelector("dl")?.textContent).toContain("0");
		expect(container.textContent).toContain("lost-lines");
		expect(container.textContent).toContain("repository");
		await switchTab("Changes");
		expect(container.querySelector('[aria-label="Reload measurements"]')).toBeNull();
		await act(async () => required(filter()).click());
		expect(container.querySelector('[aria-label="Baseline"]')).toBeTruthy();
		expect(container.querySelector('[aria-label="Package"]')).toBeNull();
		await switchTab("Providers");
		expect(filter()).toBeNull();
		expect(container.querySelector('[aria-label="Package"]')).toBeTruthy();
		expect(container.querySelector('[aria-label="Reload toolchains"]')).toBeTruthy();
	} finally {
		globalThis.fetch = original;
	}
});
it("renders dashboard dates like the explicit local zone around midnight and DST boundaries", () => {
	const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const now = new Date("2026-03-09T00:01:00Z");
	for (const value of [
		"2026-03-08T06:59:00Z",
		"2026-03-08T07:01:00Z",
		"2026-11-01T06:30:00Z",
		"2026-03-09T00:00:00Z",
	]) {
		const explicit = formatStoredDateForDisplay(value, { timeZone });
		expect(explicit.title).toBeDefined();
		expect(formatStoredDateForDisplay(value)).toEqual(explicit);
		expect(formatStoredDateForCompactDisplay(value, {}, now)).toEqual(
			formatStoredDateForCompactDisplay(value, { timeZone }, now),
		);
	}
});

it("keeps condition targets distinct and drops previous project results during a delayed update", async () => {
	const container = installDom(false);
	activeRoot = createRoot(container);
	const original = globalThis.fetch;
	const late = Promise.withResolvers<Response>();
	const next = Promise.withResolvers<Response>();
	const common = {
		schemaVersion: 1,
		history: [],
		choices: { branches: [], revisions: [], providers: [], profiles: [], packages: [] },
	};
	const gates = {
		...common,
		view: "gates",
		current: {
			revision: "abc",
			providers: [],
			snapshot: "unique-snapshot",
			trust: "verified-run",
			status: "complete",
			limitations: [],
		},
		policies: { profiles: [] },
		assessment: {
			verdict: "blocked",
			limitations: ["unverified-evidence"],
			total: 2,
			conditions: ["core", "dom"].map((target) => ({
				id: "policy/main/requiredScopes " + target,
				origin: "policy/main",
				kind: "requiredScopes",
				scope: "repository",
				metric: "lines",
				state: "unavailable",
				reason: "unverified-evidence",
				severity: "blocking",
				threshold: "present",
				denominator: null,
				observed: null,
				evidence: "unique-snapshot",
			})),
		},
	};
	const calls: string[] = [];
	globalThis.fetch = Object.assign(async (input: RequestInfo | URL) => {
		calls.push(String(input));
		return calls.length === 1 ? Response.json(gates) : calls.length === 2 ? late.promise : next.promise;
	}, original);
	const render = async (projectId: string) =>
		act(async () =>
			activeRoot?.render(
				<MemoryRouter initialEntries={["/quality?view=gates"]}>
					<I18nProvider>
						<QualityPage projectId={projectId} />
					</I18nProvider>
				</MemoryRouter>,
			),
		);
	try {
		await render("first");
		expect([...container.querySelectorAll("tbody code")].map((e) => e.textContent)).toEqual(["core", "dom"]);
		expect(container.textContent?.split("unique-snapshot")).toHaveLength(2);
		const table = required(container.querySelector("table"));
		const filter = required(container.querySelector<HTMLButtonElement>("[aria-controls=quality-filters]"));
		await act(async () => filter.click());
		expect(calls).toHaveLength(1);
		expect(table.isConnected).toBe(true);
		await render("second");
		expect(table.isConnected).toBe(false);
		expect(container.textContent).not.toContain("unique-snapshot");
		await render("third");
		await act(async () => next.resolve(Response.json({ ...common, view: "empty" })));
		await act(async () => late.resolve(Response.json(gates)));
		expect(container.textContent).toContain("No measurements");
		expect(container.textContent).not.toContain("unique-snapshot");
		expect(calls).toHaveLength(3);
	} finally {
		globalThis.fetch = original;
	}
});

it("resets both Changes pages on sort and search and distinguishes unknown from zero losses", async () => {
	const container = installDom(false);
	activeRoot = createRoot(container);
	const original = globalThis.fetch;
	const calls: URLSearchParams[] = [];
	globalThis.fetch = Object.assign(async (input: RequestInfo | URL) => {
		const params = new URL(String(input), "http://localhost").searchParams;
		calls.push(params);
		return Response.json({
			schemaVersion: 1,
			view: "changes",
			history: [],
			limit: 1,
			choices: { branches: [], revisions: [], providers: [], profiles: [], packages: [] },
			current: { revision: "abc", providers: [], snapshot: "s1", status: "complete", trust: "verified-run" },
			baseline: params.has("sort") ? { revision: "def", snapshot: "s0" } : undefined,
			totals: { comparable: { found: 1 }, lost: 0, recovered: 0, measurementChanges: 0, state: "unchanged" },
			filePage: { total: 4, rows: [{ path: "a.ts", count: 3, kinds: ["persistent"], lost: 0, comparable: true }] },
		});
	}, original);
	try {
		await act(async () =>
			activeRoot?.render(
				<MemoryRouter initialEntries={["/quality?view=changes&offset=1&findingOffset=1&path=a.ts&search=a"]}>
					<I18nProvider>
						<QualityPage />
					</I18nProvider>
				</MemoryRouter>,
			),
		);
		const losses = () => container.querySelector(".dq-summary > div:nth-child(2) strong")?.textContent;
		expect(losses()).toBe("—");
		await act(async () => required(container.querySelector<HTMLButtonElement>("th button")).click());
		expect(losses()).toBe("0");
		for (const key of ["offset", "findingOffset", "path"]) expect(calls.at(-1)?.has(key)).toBe(false);
		const next = required([...container.querySelectorAll("button")].find((b) => b.textContent === "Next"));
		await act(async () => next.click());
		expect(calls.at(-1)?.get("offset")).toBe("1");
		await act(async () => {
			required(container.querySelector("form")).dispatchEvent(
				new window.Event("submit", { bubbles: true, cancelable: true }),
			);
		});
		expect(calls.at(-1)?.has("offset")).toBe(false);
		expect(calls.at(-1)?.get("search")).toBe("a");
		expect(calls).toHaveLength(4);
	} finally {
		globalThis.fetch = original;
	}
});
