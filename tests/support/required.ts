/** Fail at the lookup instead of dereferencing a missing fixture later. */
export function required<T>(value: T | null | undefined): T {
	if (value == null) throw new Error("Expected a fixture value or rendered element");
	return value;
}
