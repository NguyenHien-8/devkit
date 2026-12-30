/** Store UTC timestamps to the second. */
export function formatUtcTimestamp(date = new Date()): string {
	return `${date.toISOString().slice(0, 19)}Z`;
}

/** Calendar dates keep their written day. Instants must explicitly be UTC. */
export function parseStoredUtcDate(value: string | undefined): Date | null {
	if (!value || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d{3})?Z)?$/.test(value)) return null;
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return null;
	const iso = date.toISOString();
	return value === iso || value === formatUtcTimestamp(date) || value === iso.slice(0, 10) ? date : null;
}

export function requireStoredDate(value: string): string {
	if (value && !parseStoredUtcDate(value))
		throw new Error(`Invalid stored date "${value}". Use YYYY-MM-DD or a UTC timestamp ending in Z.`);
	return value;
}

/** The UTC second a record was created. A calendar date or an unreadable value has none, so it cannot identify a record. */
export function creationSecond(createdDate: string | undefined): number | undefined {
	if (!createdDate?.includes(":")) return undefined;
	const date = parseStoredUtcDate(createdDate);
	return date ? Math.floor(date.getTime() / 1000) : undefined;
}
