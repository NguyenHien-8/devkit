import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { SearchGlyphIcon } from "../../../shared/web/components/ui/icons";
import { normalizeSearch } from "../domain/explorer";
import type { Navigation, View } from "./controls";

export function FileSearch({ nav, data }: { nav: Navigation; data: View<"coverage"> }) {
	const id = useId();
	const query = nav.params.get("search") ?? "";
	const [text, setText] = useState(query);
	const [open, setOpen] = useState(false);
	const [index, select] = useState(-1);
	const term = normalizeSearch(text);
	const matches = nav.busy || term !== query ? [] : data.breakdown.suggestions;
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const latest = useRef(nav);
	useLayoutEffect(() => {
		latest.current = nav;
	}, [nav]);
	useEffect(() => {
		setText(query);
		select(-1);
		return () => clearTimeout(timer.current);
	}, [query]);
	const snapshot = data.current.snapshot;
	function apply(value: string) {
		clearTimeout(timer.current);
		latest.current.go({ search: value, snapshot }, true);
	}
	function choose(file: string) {
		clearTimeout(timer.current);
		setOpen(false);
		nav.go({ file, snapshot, search: term, line: "", side: "" });
	}
	const visible = open && !!term && matches.length > 0;
	useEffect(() => {
		if (visible && index >= 0) document.getElementById(id + index)?.scrollIntoView({ block: "nearest" });
	}, [visible, index, id]);
	return (
		<div className="dq-search">
			<SearchGlyphIcon />
			<input
				type="search"
				role="combobox"
				aria-label="Search files"
				placeholder="Search files"
				autoComplete="off"
				maxLength={512}
				value={text}
				aria-autocomplete="list"
				aria-expanded={visible}
				aria-controls={id}
				aria-activedescendant={visible && index >= 0 ? id + index : undefined}
				onFocus={() => setOpen(true)}
				onBlur={() => setOpen(false)}
				onChange={(e) => {
					const raw = e.currentTarget.value;
					setText(raw);
					select(-1);
					setOpen(true);
					clearTimeout(timer.current);
					timer.current = setTimeout(() => apply(normalizeSearch(raw)), 240);
				}}
				onKeyDown={(e) => {
					if (e.key === "Escape") {
						e.preventDefault();
						setOpen(false);
						select(-1);
					}
					if (["ArrowDown", "ArrowUp"].includes(e.key) && matches.length) {
						e.preventDefault();
						setOpen(true);
						select(e.key === "ArrowDown" ? (index + 1) % matches.length : index <= 0 ? matches.length - 1 : index - 1);
					}
					if (e.key === "Enter") {
						e.preventDefault();
						const file = matches[index];
						if (visible && file) choose(file);
						else {
							apply(term);
							setOpen(false);
						}
					}
				}}
			/>
			<div id={id} role="listbox" aria-label="Matching files" hidden={!visible}>
				{matches.map((file, i) => (
					<button
						type="button"
						role="option"
						key={file}
						id={id + i}
						tabIndex={-1}
						aria-selected={index === i}
						onMouseDown={(e) => e.preventDefault()}
						onClick={() => choose(file)}
					>
						{file}
					</button>
				))}
			</div>
		</div>
	);
}
