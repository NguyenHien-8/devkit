/** Narrow a required lookup without treating zero, false or an empty string as missing. */
export function requireValue<T>(value: T): NonNullable<T> {
  if (value === undefined || value === null) throw new TypeError(`Expected a required value, received ${value}`)
  return value
}

/** Read a known slot of an array or typed buffer. Keep nullable entries intact. */
export function itemAt<T>(items: ArrayLike<T>, index: number): T {
  const value = items[index]
  if (value === undefined) throw new RangeError(`Missing item at index ${index} (length ${items.length})`)
  return value
}
