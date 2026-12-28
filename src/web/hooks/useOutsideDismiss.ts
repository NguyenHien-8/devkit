import { type RefObject, useEffect } from "react";

export function useOutsideDismiss(
	container: RefObject<HTMLElement | null>,
	open: boolean,
	setOpen: (open: boolean) => void,
) {
	useEffect(() => {
		if (!open) return;
		const closeOutside = (event: MouseEvent) => {
			if (!container.current?.contains(event.target as Node)) setOpen(false);
		};
		document.addEventListener("mousedown", closeOutside);
		return () => document.removeEventListener("mousedown", closeOutside);
	}, [container, open, setOpen]);
}
