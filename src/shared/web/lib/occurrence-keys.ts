/** Read-only lists can repeat the same value. Inserting a different value
 * must not change the keys of later entries. */
export function withOccurrenceKeys<T>(items: readonly T[], identity: (item: T) => string) {
	const seen = new Map<string, number>();
	return items.map((item) => {
		const value = identity(item);
		const occurrence = seen.get(value) ?? 0;
		seen.set(value, occurrence + 1);
		return { item, key: `${occurrence}:${value}` };
	});
}
