import { afterEach, beforeEach, expect, it, jest } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import type { DevKitConfig } from "../../src/features/settings/types/settings.ts";
import Settings from "../../src/features/settings/web/components/Settings.tsx";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";
import { PageHeader } from "../../src/shared/web/components/PageHeader.tsx";
import { BrowserAccessProvider } from "../../src/shared/web/contexts/BrowserAccessContext.tsx";
import { ProjectProvider } from "../../src/shared/web/contexts/ProjectContext.tsx";
import { comboboxValue, findCombobox, selectComboboxOption, setNativeInputValue } from "../support/react-dom-input.ts";
import { required } from "../support/required.ts";

const originalFetch = globalThis.fetch;
const globals = ["window", "document", "navigator", "Element", "HTMLElement", "Event", "IS_REACT_ACT_ENVIRONMENT"];
const originalGlobals = new Map(globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
let root: Root | undefined;
let dom: JSDOM | undefined;

beforeEach(() => {
	dom = new JSDOM("<div id='root'></div>", { url: "http://localhost" });
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	globalThis.window = dom.window as unknown as Window & typeof globalThis;
	globalThis.document = dom.window.document as unknown as Document;
	globalThis.navigator = dom.window.navigator as unknown as Navigator;
	globalThis.Element = dom.window.Element;
	globalThis.HTMLElement = dom.window.HTMLElement;
	globalThis.Event = dom.window.Event;
	// See react-dom-input.ts: typing into a field needs these no-ops.
	const prototype = dom.window.HTMLElement.prototype as unknown as { attachEvent: () => void; detachEvent: () => void };
	prototype.attachEvent = () => {};
	prototype.detachEvent = () => {};
});

afterEach(() => {
	jest.useRealTimers();
	act(() => root?.unmount());
	dom?.window.close();
	globalThis.fetch = originalFetch;
	for (const [name, descriptor] of originalGlobals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
});

const config: DevKitConfig = {
	dataVersion: DEVKIT_DATA_VERSION,
	projectName: "Settings test",
	statuses: ["To Do", "Done"],
	labels: [],
	dateFormat: "YYYY-MM-DD",
	definitionOfDone: ["Old item"],
	defaultEditor: "vim",
};

/**
 * Answers the page's requests with `config` and returns the body of every save it receives. With `refuseSaves` set,
 * the server answers every save with an error.
 */
function serveConfig({ refuseSaves = false } = {}): Record<string, unknown>[] {
	const writes: Record<string, unknown>[] = [];
	globalThis.fetch = (async (input, init) => {
		const path = String(input);
		if (path.endsWith("/statuses")) return Response.json(config.statuses);
		if (init?.method === "PUT") {
			const body = JSON.parse(String(init.body)) as Record<string, unknown>;
			writes.push(body);
			if (refuseSaves) return Response.json({ error: "Refused" }, { status: 500 });
			return Response.json({ ...config, ...body });
		}
		return Response.json(config);
	}) as typeof fetch;
	return writes;
}

/** Renders the Settings page, as a published site shows it when `readOnly` is set. */
async function renderSettings({ readOnly = false } = {}) {
	const container = required(document.getElementById("root"));
	root = createRoot(container);
	const page = readOnly ? (
		<BrowserAccessProvider snapshot={{ version: "1.0.0", config }}>
			<Settings />
		</BrowserAccessProvider>
	) : (
		<Settings />
	);
	await act(async () => root?.render(page));
	return container;
}

function button(name: string) {
	const result = Array.from(document.querySelectorAll("button")).find((item) => item.textContent?.trim() === name);
	if (!result) throw new Error(`Missing button: ${name}`);
	return result;
}

function field<Field extends HTMLElement = HTMLInputElement>(selector: string) {
	const result = document.querySelector<Field>(selector);
	if (!result) throw new Error(`Missing field: ${selector}`);
	return result;
}

it("keeps the project label outside a router and on Settings, hiding it only on compact pages", async () => {
	const container = required(document.getElementById("root"));
	root = createRoot(container);
	const header = (
		<ProjectProvider config={config}>
			<PageHeader title="Page" />
		</ProjectProvider>
	);
	await act(async () => root?.render(header));
	expect(container.textContent).toContain(config.projectName);
	for (const path of ["/settings", "/tasks", "/tasks/DEV-1"]) {
		await act(async () =>
			root?.render(
				<MemoryRouter key={path} initialEntries={[path]}>
					{header}
				</MemoryRouter>,
			),
		);
		expect(container.textContent?.includes(config.projectName)).toBe(path !== "/tasks");
	}
});

it("offers no editor command field and saves an empty checklist after its last item is removed", async () => {
	const writes = serveConfig();
	const container = await renderSettings();
	expect(container.querySelector("#defaultEditor")).toBeNull();
	await act(async () => button("Remove").click());
	// A successful save starts a 3 second timer that hides its message. Fake timers let the test
	// finish that timer without waiting for it.
	jest.useFakeTimers();
	await act(async () => button("Save").click());
	expect(writes).toHaveLength(1);
	expect(writes[0]?.definitionOfDone).toEqual([]);
	await act(async () => jest.runAllTimers());
});

it("keeps Save disabled while the only change is an empty Definition of Done item", async () => {
	serveConfig();
	await renderSettings();
	await act(async () => button("Add item").click());
	const added = field('input[aria-label="Definition of Done item 2"]');
	expect(document.activeElement).toBe(added);
	// Save leaves out empty items, so saving now would rewrite the config with the values it already holds.
	expect(button("Save").disabled).toBe(true);
	await act(async () => setNativeInputValue(added, "New item"));
	expect(button("Save").disabled).toBe(false);
});

it("offers None for a default status that is not set, and choosing it again leaves nothing to save", async () => {
	serveConfig();
	await renderSettings();
	// The fixture stores no default status.
	const defaultStatus = findCombobox(document, "Default status");
	expect(comboboxValue(defaultStatus)).toBe("");
	expect(defaultStatus.textContent).toBe("None");
	await selectComboboxOption(defaultStatus, "To Do");
	expect(button("Save").disabled).toBe(false);
	await selectComboboxOption(defaultStatus, "");
	expect(button("Save").disabled).toBe(true);
});

it("returns to the stored settings on Cancel, after a save the server refused", async () => {
	serveConfig({ refuseSaves: true });
	await renderSettings();
	// The fixture leaves auto commit unset.
	const autoCommit = field("#autoCommit");
	await act(async () => autoCommit.click());
	await act(async () => button("Save").click());
	expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
	await act(async () => button("Cancel").click());
	expect(autoCommit.checked).toBe(false);
	expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0);
	expect(button("Save").disabled).toBe(true);
});

it("moves focus to the first field Save finds invalid, and sends nothing", async () => {
	const writes = serveConfig();
	await renderSettings();
	const projectName = field("#projectName");
	await act(async () => setNativeInputValue(projectName, " "));
	await act(async () => setNativeInputValue(field("#defaultPort"), "70000"));
	await act(async () => button("Save").click());
	// Save sits in the header, so the message under the field can be out of view.
	expect(document.activeElement).toBe(projectName);
	expect(writes).toHaveLength(0);
});

it("shows a published site's settings as text, without controls that cannot save", async () => {
	const container = await renderSettings({ readOnly: true });
	expect(container.textContent).toContain("Settings test");
	expect(container.textContent).toContain("Old item");
	expect(container.querySelectorAll("input, select, textarea, button")).toHaveLength(0);
});
