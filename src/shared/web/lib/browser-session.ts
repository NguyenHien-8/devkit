// A document keeps its original binding even if another tab switches workspaces.
export const browserSession = { id: "", manage: false, projects: false, map: "/plugins/groma" };

export async function sessionFetch(url: string, options?: RequestInit) {
	if (!browserSession.id) return fetch(url, options);
	const headers = new Headers(options?.headers);
	headers.set("X-DevKit-Session", browserSession.id);
	const response = await fetch(url, { ...options, headers });
	if (response.headers.get("X-DevKit-Stale")) window.dispatchEvent(new Event("devkit-stale"));
	return response;
}
