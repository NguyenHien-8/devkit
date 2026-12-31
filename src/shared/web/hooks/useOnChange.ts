import { type EffectCallback, useEffect, useEffectEvent, useLayoutEffect } from "react";

// A navigation or input change triggers an action using the latest committed
// values. Changes to those values alone must not steal focus or reset edits.
type Action<K> = (key: K) => ReturnType<EffectCallback>;
export function useOnChange<K>(key: K, action: Action<K>) {
	const run = useEffectEvent(action);
	useEffect(() => run(key), [key]);
}
export function useOnLayoutChange<K>(key: K, action: Action<K>) {
	const run = useEffectEvent(action);
	useLayoutEffect(() => run(key), [key]);
}
