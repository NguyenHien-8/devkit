import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { JSDOM } from "jsdom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import SideNavigation from "../../src/app/web/components/SideNavigation.tsx";
import type { GromaStatusResponse } from "../../src/features/architecture/types/groma.ts";
import ArchitecturePage from "../../src/features/architecture/web/components/ArchitecturePage.tsx";
import type { BrowserSnapshot } from "../../src/features/export/web/lib/browser-snapshot.ts";
import ProjectInitializationForm from "../../src/features/settings/web/components/ProjectInitializationForm";
import TaskFileList from "../../src/features/tasks/web/components/TaskFileList.tsx";
import { overviewTaskProject } from "../../src/features/tasks/web/lib/task-links.ts";
import WorkspacePage from "../../src/features/workspaces/web/components/WorkspacePage.tsx";
import { WorkspaceProvider } from "../../src/features/workspaces/web/contexts/WorkspaceContext.tsx";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";
import { AddressBarLocationProvider } from "../../src/shared/web/contexts/AddressBarLocationContext.tsx";
import { BrowserAccessProvider } from "../../src/shared/web/contexts/BrowserAccessContext.tsx";
import { I18nProvider } from "../../src/shared/web/contexts/I18nContext.tsx";
import { ThemeProvider } from "../../src/shared/web/contexts/ThemeContext.tsx";
import { ApiClient } from "../../src/shared/web/lib/api.ts";
import { required } from "../support/required.ts";

const originalFetch = globalThis.fetch;
const globals = [
	"window",
	"document",
	"navigator",
	"localStorage",
	"Node",
	"Element",
	"HTMLElement",
	"HTMLIFrameElement",
	"Event",
	"CustomEvent",
	"WebSocket",
	"ResizeObserver",
	"IS_REACT_ACT_ENVIRONMENT",
];
const originalGlobals = new Map(globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
let root: Root | undefined;
let dom: JSDOM | undefined;

beforeEach(() => {
	dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
	globalThis.localStorage = dom.window.localStorage;
	globalThis.Node = dom.window.Node;
	globalThis.Element = dom.window.Element;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.HTMLIFrameElement = dom.window.HTMLIFrameElement;
	globalThis.Event = dom.window.Event;
	globalThis.CustomEvent = dom.window.CustomEvent;
	Object.assign(globalThis, {
		ResizeObserver: class {
			constructor(private notify: () => void) {}
			observe(panel: HTMLElement) {
				Object.defineProperty(panel, "clientHeight", { value: 166, configurable: true });
				this.notify();
			}
			disconnect() {}
		},
		WebSocket: class {
			close() {}
		},
	});
	dom.window.matchMedia = ((query: string) => ({
		matches: query.includes("dark"),
		media: query,
		onchange: null,
		addListener: () => {},
		removeListener: () => {},
		addEventListener: () => {},
		removeEventListener: () => {},
		dispatchEvent: () => false,
	})) as unknown as typeof window.matchMedia;
});

afterEach(() => {
	act(() => {
		root?.unmount();
	});
	root = undefined;
	dom?.window.close();
	dom = undefined;
	globalThis.fetch = originalFetch;
	for (const [name, descriptor] of originalGlobals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else delete (globalThis as Record<string, unknown>)[name];
	}
});

function renderWithProviders(ui: ReactNode, initialTheme: "light" | "dark" = "dark", entry = "/architecture") {
	localStorage.setItem("devkit-theme", initialTheme);
	const container = required(document.getElementById("root"));
	root = createRoot(container);
	return act(async () => {
		required(root).render(
			<MemoryRouter initialEntries={[entry]}>
				<I18nProvider>
					<ThemeProvider>
						<BrowserAccessProvider>{ui}</BrowserAccessProvider>
					</ThemeProvider>
				</I18nProvider>
			</MemoryRouter>,
		);
	});
}

async function sendMapMessage(data: object, origin = window.location.origin) {
	await act(async () => {
		window.dispatchEvent(
			new window.MessageEvent("message", {
				origin,
				source: document.querySelector("iframe")?.contentWindow,
				data,
			}),
		);
	});
}

describe("Architecture navigation and Groma onboarding states", () => {
	it("shows the task prefix before Advanced Settings and remembers the config location across Custom", async () => {
		globalThis.fetch = (async () =>
			Response.json({
				initialized: false,
				defaultProjectName: "Shop",
				projectPath: "/work/shop",
			})) as unknown as typeof fetch;
		await renderWithProviders(<ProjectInitializationForm onInitialized={() => {}} />);
		const form = required(document.querySelector("form"));
		expect(form.querySelector<HTMLInputElement>("#initProjectName")?.value).toBe("Shop");
		expect(form.querySelector("#initTaskPrefix")).toBeTruthy();
		await act(async () => required(form.querySelector<HTMLButtonElement>("button[aria-expanded]")).click());
		const choose = (value: string) =>
			required(form.querySelector<HTMLInputElement>(`input[name="devkitDirectorySource"][value="${value}"]`)).click();
		await act(async () => choose("custom"));
		await act(async () => choose(".devkit"));
		expect(form.querySelector<HTMLInputElement>('input[name="configLocation"]:checked')?.value).toBe("folder");
	});

	it("keeps a child element selected on a nested map", async () => {
		globalThis.fetch = (async () =>
			Response.json({
				engineVersion: "1.0.0",
				mountKey: "shop",
				projectLinks: [{ devkitId: "storefront_web", gromaKey: "storefront-web" }],
				architectureInitialized: true,
			})) as unknown as typeof fetch;

		await renderWithProviders(
			<WorkspaceProvider scopeId="commerce" projects={[]}>
				<TaskOrMap />
			</WorkspaceProvider>,
			"dark",
			"/projects/commerce/tasks?project=storefront_web&task=TASK-1",
		);
		const [element, file, url, ...rest] = document.querySelectorAll("a");
		expect(rest).toHaveLength(0);
		expect(new URL(required(element).href).searchParams.get("component")).toBe("storefront_web::wishlist");
		expect(file?.hash).toBe("#file=src/App.tsx");
		expect(file?.closest("li")?.querySelector("button")).not.toBeNull();
		expect(url?.getAttribute("href")).toBe("https://example.com");
		expect(element?.closest("li")?.querySelector("button")).toBeNull();
		const text = [...document.querySelectorAll("li")].find(
			(row) => row.textContent === "complete-a-storefront-purchase",
		);
		expect(text?.querySelector("button")).toBeNull();
		await act(async () => element?.click());
		const map = new URL(document.querySelector("iframe")?.src ?? "");
		expect(map.pathname).toBe("/plugins/groma/projects/shop/");
		expect(map.searchParams.get("component")).toBe("storefront-web::wishlist");
	});

	it("opens an ordered map link with child IDs, source, comparison and presentation intact", async () => {
		globalThis.fetch = (async () =>
			Response.json({
				architectureInitialized: true,
				projectLinks: [
					{ devkitId: "shop_web", gromaKey: "shop-web" },
					{ devkitId: "shop-web", gromaKey: "shop-web-2" },
				],
			})) as unknown as typeof fetch;
		await renderWithProviders(
			<ArchitecturePage />,
			"light",
			"/architecture?component=shop_web::cart&relationship=shop_web::cart/shop-web::pay&component=shop-web::pay" +
				"&file=shop-web/src/A%26B.ts&line=9&tab=how&flow=checkout&flow=shop-web::charge&step=2" +
				"&tag=web&not=private&tag=api&match=all&view=layers&hide=actor&hud=off&theme=blueprint" +
				"&revision=next&from=&revisions&embed=other&search=other&project=private&token=secret",
		);
		const query = new URL(required(document.querySelector("iframe")).src).searchParams;
		expect(query.getAll("component")).toEqual(["shop-web::cart", "shop-web-2::pay"]);
		expect(query.getAll("flow")).toEqual(["checkout", "shop-web-2::charge"]);
		expect(query.getAll("tag")).toEqual(["web", "api"]);
		expect([...query.keys()].filter((key) => key === "relationship" || key === "component")).toEqual([
			"component",
			"relationship",
			"component",
		]);
		expect(Object.fromEntries(query)).toMatchObject({
			relationship: "shop-web::cart/shop-web-2::pay",
			file: "shop-web-2/src/A&B.ts",
			line: "9",
			tab: "how",
			step: "2",
			not: "private",
			match: "all",
			view: "layers",
			hide: "actor",
			hud: "off",
			theme: "blueprint",
			revision: "next",
			from: "",
			revisions: "",
			embed: "devkit",
			search: "devkit",
		});
		expect(query.has("token")).toBe(false);
		expect(query.has("project")).toBe(false);
	});

	it("refuses an unmapped relationship endpoint even alongside a valid selection", async () => {
		globalThis.fetch = (async () => Response.json({ architectureInitialized: true })) as unknown as typeof fetch;
		await renderWithProviders(
			<ArchitecturePage />,
			"dark",
			"/architecture?component=cart&relationship=cart/private::pay",
		);
		expect(document.querySelector("iframe")).toBeNull();
		expect(document.querySelector('[role="alert"]')).not.toBeNull();
	});

	it("opens a referenced flow on the map of the project that owns the task", async () => {
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			const { pathname, searchParams } = new URL(String(input), window.location.origin);
			if (pathname !== "/api/groma/status") return Response.json([]);
			const project = searchParams.get("project");
			return Response.json({
				engineVersion: "1.0.0",
				architectureInitialized: true,
				...(project ? { mountKey: project } : {}),
			});
		}) as typeof fetch;

		const storefront = { id: "storefront", path: "./storefront" };
		await renderWithProviders(
			<WorkspaceProvider rootName="Company" projects={[storefront]}>
				<WorkspaceOverview />
			</WorkspaceProvider>,
			"dark",
			"/tasks?project=.&task=ORB-1",
		);
		const [rootFlow, childFlow] = document.querySelectorAll("a");
		// The workspace map can leave out a child project's flows, so the child's own map page loads.
		expect(childFlow?.getAttribute("href")).toBe("/projects/storefront/architecture?flow=place-an-order");
		let loadsPage: boolean | undefined;
		document.addEventListener(
			"click",
			(event) => {
				loadsPage = !event.defaultPrevented;
				event.preventDefault();
			},
			{ once: true },
		);
		await act(async () => childFlow?.click());
		expect(loadsPage).toBe(true);
		expect(rootFlow?.getAttribute("href")).toBe("/architecture?flow=complete-checkout");
		await act(async () => rootFlow?.click());
		expect(new URL(document.querySelector("iframe")?.src ?? "").searchParams.get("flow")).toBe("complete-checkout");

		act(() => root?.unmount());
		await renderWithProviders(
			<WorkspaceProvider selectedId="storefront" projects={[storefront]}>
				<ArchitecturePage projectId="storefront" />
			</WorkspaceProvider>,
			"dark",
			"/architecture?flow=place-an-order",
		);
		const map = new URL(document.querySelector("iframe")?.src ?? "");
		expect(map.pathname).toBe("/plugins/groma/projects/storefront/");
		expect(map.searchParams.get("flow")).toBe("place-an-order");
	});

	it("keeps the live map on Back or Close but focuses an explicit element link", async () => {
		globalThis.fetch = (async (input: RequestInfo | URL) =>
			String(input).startsWith("/api/groma/status")
				? Response.json({ engineVersion: "1.0.0", architectureInitialized: true, mountKey: "storefront" })
				: Response.json({ projectName: "Storefront", openTasks: 1 })) as typeof fetch;
		const storefront = { id: "storefront", path: "./commerce/storefront", treePath: "commerce/storefront" };

		await renderWithProviders(
			<WorkspaceProvider selectedId="storefront" projects={[storefront]}>
				<ProjectMap />
			</WorkspaceProvider>,
			"dark",
			"/architecture?component=wishlist&task=TASK-1",
		);
		const iframe = document.querySelector("iframe");
		expect(new URL(iframe?.src ?? "").pathname).toBe("/plugins/groma/projects/storefront/");
		const frame = iframe?.contentWindow;
		if (!frame) throw new Error("Missing embedded map");
		const messages: unknown[] = [];
		frame.postMessage = (data: unknown) => messages.push(data);
		function expectTaskClearedInPlace() {
			expect(messages).toContainEqual({ gromaClearTask: true });
			expect(messages).not.toContainEqual({ gromaView: "?component=wishlist" });
			messages.length = 0;
		}

		await sendMapMessage({ gromaCloseTask: true });
		expectTaskClearedInPlace();
		await sendMapMessage({ gromaOpenTask: { taskId: "TASK-1" } });
		await act(async () => document.querySelector("button")?.click());
		expectTaskClearedInPlace();
		await sendMapMessage({ gromaOpenTask: { taskId: "TASK-1" } });
		await sendMapMessage({ gromaCloseTask: true });
		expectTaskClearedInPlace();
		await sendMapMessage({ gromaOpenTask: { taskId: "TASK-1" } });
		await act(async () => required(document.querySelector("a")).click());
		expect(messages).toContainEqual({ gromaView: "?component=wishlist" });
	});

	it("keeps the workspace map loaded under an expanded task and on return", async () => {
		const address = "/architecture?component=storefront%3A%3Awishlist";
		window.history.replaceState(null, "", address);
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			const path = new URL(String(input), window.location.origin).pathname;
			if (path === "/api/groma/status") {
				return Response.json({
					engineVersion: "1.0.0",
					architectureInitialized: true,
					projectLinks: [{ devkitId: "storefront", gromaKey: "sales-storefront" }],
				});
			}
			if (path.endsWith("/api/status")) return Response.json({ initialized: true });
			if (path.endsWith("/api/overview")) return Response.json({ projectName: "Storefront", openTasks: 1 });
			if (path.endsWith("/api/task/TASK-1")) {
				return Response.json({
					id: "TASK-1",
					title: "Wishlist",
					status: "To Do",
					labels: [],
					assignee: [],
					dependencies: [],
				});
			}
			return Response.json([]);
		}) as typeof fetch;
		root = createRoot(required(document.getElementById("root")));
		await act(async () => {
			required(root).render(
				<WorkspaceProvider rootName="Company" projects={[{ id: "storefront", path: "./storefront" }]}>
					<WorkspacePage />
				</WorkspaceProvider>,
			);
		});
		const iframe = required(document.querySelector("iframe"));
		expect(new URL(iframe.src).searchParams.get("component")).toBe("sales-storefront::wishlist");
		const map = iframe.contentDocument;
		expect(map).toBeTruthy();
		expect(window.getComputedStyle(iframe).visibility).toBe("hidden");
		await act(async () => {
			iframe.dispatchEvent(new Event("load"));
		});
		expect(window.getComputedStyle(iframe).visibility).toBe("visible");
		await sendMapMessage({ gromaOpenTask: { taskId: "TASK-1", projectKey: "sales-storefront" } });
		expect(new URLSearchParams(window.location.search).get("project")).toBe("storefront");
		expect(document.querySelector("[data-panel-scroll-body] h1")?.textContent).toBe("Wishlist");
		expect(document.querySelector("iframe")?.contentDocument).toBe(map);
		await act(async () => required(document.querySelector<HTMLButtonElement>('button[aria-label="Expand"]')).click());
		expect(window.location.pathname).toContain("/TASK-1");
		expect(document.querySelector("iframe")?.contentDocument).toBe(map);
		await act(async () => {
			const back = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
			required(document.querySelector<HTMLButtonElement>('button[aria-label="Close task"]')).click();
			await back;
		});
		expect(window.location.pathname + window.location.search).toBe(address);
		expect(document.querySelector("iframe")?.contentDocument).toBe(map);
		expect(window.getComputedStyle(iframe).visibility).toBe("visible");
	});

	it("resolves embedded tasks in the displayed scope and never guesses a shared task owner", async () => {
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			const path = new URL(String(input), window.location.origin).pathname;
			if (path === "/api/groma/status") {
				return Response.json({
					engineVersion: "1.0.0",
					architectureInitialized: true,
					mountKey: "commerce",
					projectLinks: [{ devkitId: "checkout", gromaKey: "checkout-api" }],
				});
			}
			const ids = path.startsWith("/projects/checkout/") ? ["TASK-1"] : ["TASK-1", "TASK-2"];
			return Response.json({
				config: { statuses: ["To Do", "Done"] },
				tasks: ids.map((id) => ({ id, title: id, status: "To Do", labels: [], assignee: [], dependencies: [] })),
				decisions: [],
				drafts: [],
			});
		}) as typeof fetch;
		const projects = [
			{ id: "commerce", path: "./commerce", treePath: "commerce", children: ["checkout"] },
			{ id: "checkout", path: "./commerce/checkout", treePath: "commerce/checkout", parentId: "commerce" },
		];

		await renderWithProviders(
			<WorkspaceProvider rootName="Company" projects={projects}>
				<ArchitecturePage projectId="commerce" />
				<TaskOwner />
			</WorkspaceProvider>,
		);
		async function openTask(taskId: string, projectKey?: string) {
			await sendMapMessage({ gromaOpenTask: { taskId, projectKey } });
			return document.querySelector("output")?.textContent;
		}

		expect(await openTask("TASK-1", "root")).toBe("commerce");
		expect(await openTask("TASK-1", "checkout-api")).toBe("checkout");
		expect(await openTask("TASK-1", "checkout")).toBe("");
		expect(await openTask("TASK-1")).toBe("");
		expect(await openTask("TASK-2")).toBe("commerce");
		expect(await openTask("TASK-1", "unknown")).toBe("");
	});

	it("does not open a same-named Groma project without a matching checkout", async () => {
		globalThis.fetch = (async () =>
			Response.json({
				engineVersion: "1.0.0",
				architectureInitialized: true,
				projectLinks: [],
			})) as unknown as typeof fetch;
		await renderWithProviders(
			<WorkspaceProvider selectedId="checkout" projects={[]}>
				<ArchitecturePage projectId="checkout" />
			</WorkspaceProvider>,
		);
		expect(document.querySelector("iframe")).toBeNull();
		expect(document.querySelector('[role="alert"]')).not.toBeNull();
	});

	it("embeds a published map with task pins and flow links without a server", async () => {
		const snapshot = {
			version: "1",
			architectureMap: "../architecture/auto/",
			config: {
				dataVersion: DEVKIT_DATA_VERSION,
				projectName: "Demo",
				labels: [],
				dateFormat: "yyyy-mm-dd",
				statuses: ["Open", "Done"],
			},
			tasks: [
				{
					id: "DEV-1",
					title: "Example",
					status: "Open",
					dependencies: [],
					labels: [],
					assignee: [],
					createdDate: "2026-01-01",
					references: ["flow:signup"],
				},
			],
		} as BrowserSnapshot;
		const requests: string[] = [];
		globalThis.fetch = (async (input) => {
			requests.push(String(input));
			return Response.json({});
		}) as typeof fetch;
		await renderWithProviders(
			<BrowserAccessProvider snapshot={snapshot}>
				<SideNavigation />
				<TaskFileList
					title="References"
					items={[{ value: "signup", kind: "flow" }]}
					emptyText=""
					entryName="reference"
				/>
				<ArchitecturePage />
			</BrowserAccessProvider>,
			"light",
			"/architecture?component=api",
		);
		expect(document.querySelector('a[href="/architecture"]')).not.toBeNull();
		expect(document.querySelector('a[href="/architecture?flow=signup"]')).not.toBeNull();
		expect(document.body.textContent).toContain("Overview");
		const overview = await new ApiClient({}, snapshot).fetchProjectOverview();
		expect(overview.openTasks).toBe(1);
		expect(overview.drafts).toEqual([]);
		expect(requests.some((url) => url.includes("/api/overview"))).toBe(false);
		const frame = required(document.querySelector("iframe"));
		expect(frame.getAttribute("src")).toContain("../architecture/auto/?embed=devkit");
		expect(frame.src).toContain("theme=devkit-light");
		expect(frame.src).toContain("component=api");
		const messages: unknown[] = [];
		required(frame.contentWindow).postMessage = (value: unknown) => {
			messages.push(value);
		};
		await act(async () => {
			frame.dispatchEvent(new window.Event("load"));
		});
		expect(messages).toContainEqual(
			expect.objectContaining({
				devkitPublishedWork: expect.objectContaining({
					items: [expect.objectContaining({ id: "DEV-1" })],
				}),
			}),
		);
		expect(requests.some((url) => url.includes("/api/groma"))).toBe(false);
	});

	it("hides Architecture for snapshots without a map", async () => {
		await renderWithProviders(
			<BrowserAccessProvider
				snapshot={{
					version: "1",
					tasks: [],
					config: {
						dataVersion: DEVKIT_DATA_VERSION,
						projectName: "Demo",
						statuses: [],
						labels: [],
						dateFormat: "yyyy-mm-dd",
					},
				}}
			>
				<SideNavigation />
			</BrowserAccessProvider>,
		);
		expect(document.querySelector('a[href="/architecture"]')).toBeNull();
		expect(document.querySelector('a[href="#/projects"]')).not.toBeNull();
		expect(document.querySelector('a[href="/drafts"]')).toBeNull();
	});

	it("always shows Architecture in SideNavigation on live sessions", async () => {
		globalThis.fetch = (async () => new Response(JSON.stringify({ version: "2.0.0" }))) as unknown as typeof fetch;
		await renderWithProviders(<SideNavigation hasArchitecture={false} />);
		const links = [...document.querySelectorAll("a")].map((link) => link.textContent?.trim());
		expect(links).toContain("Architecture");
	});

	it("offers local setup without calling an installer", async () => {
		globalThis.fetch = (async (input) => {
			expect(String(input)).toBe("/api/groma/status");
			return Response.json({ architectureInitialized: false, engineVersion: "1.0.0" });
		}) as typeof fetch;
		await renderWithProviders(<ArchitecturePage />, "dark");
		expect(document.querySelector("iframe")).toBeNull();
		expect(document.body.textContent).toContain("Set up architecture map");

		const setupButton = [...document.querySelectorAll("button")].find((btn) =>
			btn.textContent?.includes("Set up architecture map"),
		);
		expect(setupButton).toBeDefined();

		await act(async () => {
			required(setupButton).click();
		});
		const iframe = document.querySelector("iframe");
		expect(iframe).not.toBeNull();
		expect(iframe?.getAttribute("src")).toBe("/plugins/groma/?embed=devkit&search=devkit&theme=devkit-dark");
	});

	it("opens initialized repositories directly with devkit-light when DevKit is in light mode", async () => {
		const readyStatus: GromaStatusResponse = { engineVersion: "1.0.0", architectureInitialized: true, running: true };
		globalThis.fetch = (async () => new Response(JSON.stringify(readyStatus))) as unknown as typeof fetch;

		await renderWithProviders(
			<>
				<SideNavigation />
				<ArchitecturePage />
			</>,
			"light",
		);
		const iframe = document.querySelector("iframe");
		expect(iframe).not.toBeNull();
		expect(iframe?.getAttribute("src")).toBe("/plugins/groma/?embed=devkit&search=devkit&theme=devkit-light");
		await sendMapMessage({ gromaScheme: "dark" }, "https://another.example");
		await sendMapMessage({ gromaScheme: "unlisted" });
		expect(localStorage.getItem("devkit-theme")).toBe("light");
		await sendMapMessage({ gromaScheme: "dark" });
		expect(localStorage.getItem("devkit-theme")).toBe("dark");
		expect(document.documentElement.classList.contains("dark")).toBe(true);
		expect(document.querySelector("iframe")).toBe(iframe);
		expect(iframe?.getAttribute("src")).toContain("theme=devkit-light");
		await sendMapMessage({ gromaOpenSearch: true }, "https://another.example");
		expect(document.querySelector('input[type="search"]')).toBeNull();
		await sendMapMessage({ gromaOpenSearch: true });
		expect(document.querySelector('input[type="search"]')).toBeTruthy();
	});
});

const flowReference = (value: string, projectId: string) => (
	<BrowserAccessProvider projectId={projectId}>
		<TaskFileList
			title="References"
			items={[{ value, kind: "flow" }]}
			emptyText=""
			entryName="reference"
			fileViewer={{ viewedFile: null }}
		/>
	</BrowserAccessProvider>
);

function TaskOrMap() {
	const { pathname } = useLocation();
	if (pathname === "/projects/commerce/architecture") return <ArchitecturePage projectId="commerce" />;
	return (
		<BrowserAccessProvider projectId="storefront_web">
			<TaskFileList
				title="References"
				items={[
					{ value: "wishlist", kind: "element", element: { id: "wishlist", kind: "component" } },
					{ value: "src/App.tsx", kind: "path" },
					{ value: "https://example.com", kind: "url" },
					{ value: "complete-a-storefront-purchase", kind: "text" },
				]}
				emptyText=""
				entryName="reference"
				fileViewer={{ viewedFile: null }}
			/>
		</BrowserAccessProvider>
	);
}

function WorkspaceOverview() {
	const { pathname } = useLocation();
	if (pathname === "/architecture") return <ArchitecturePage />;
	return (
		<>
			{flowReference("complete-checkout", ".")}
			{flowReference("place-an-order", "storefront")}
		</>
	);
}

function ProjectMap() {
	// Single-project pages render their own route beneath the address bar's task.
	const location = useLocation();
	const navigate = useNavigate();
	return (
		<AddressBarLocationProvider>
			<Routes location={location}>
				<Route path="/architecture" element={<ArchitecturePage projectId="storefront" />} />
			</Routes>
			<button type="button" onClick={() => navigate(-1)}>
				Back
			</button>
			<Link to="/architecture?component=wishlist">Wishlist</Link>
		</AddressBarLocationProvider>
	);
}

function TaskOwner() {
	return <output>{overviewTaskProject(useLocation())}</output>;
}
