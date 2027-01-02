import { useMemo, useState } from "react";
import type { Segment } from "../domain/explorer";
import { type Navigation, percent, type View } from "./controls";
export const tone = (n: number | null) => (n === null ? "muted" : n >= 80 ? "good" : n >= 50 ? "mid" : "low");

function arc(x: number, y: number, r: number, t: number) {
	const point = (a: number, d: number) => [110 + Math.sin(a) * d, 110 - Math.cos(a) * d].join(" ");
	const flag = y - x > Math.PI ? 1 : 0;
	return [
		"M",
		point(x, r),
		"A",
		r,
		r,
		0,
		flag,
		1,
		point(y, r),
		"L",
		point(y, t),
		"A",
		t,
		t,
		0,
		flag,
		0,
		point(x, t),
		"Z",
	].join(" ");
}

type Tile = {
	node: Segment;
	level: number;
	start: number;
	span: number;
	x: number;
	y: number;
	width: number;
	height: number;
};
function layout(chart: Segment[], total: number) {
	const tiles: Tile[] = [];
	function visit(
		nodes: Segment[],
		parent: number,
		level: number,
		origin: number,
		span: number,
		left: number,
		top: number,
		w0: number,
		h0: number,
	) {
		let start = origin;
		let x = left;
		let y = top;
		let width = w0;
		let height = h0;
		let remaining = parent;
		for (const node of nodes) {
			const size = (span * node.found) / parent;
			const horizontal = width >= height;
			const w = horizontal ? (width * node.found) / remaining : width;
			const h = horizontal ? height : (height * node.found) / remaining;
			tiles.push({ node, level, start, span: size, x, y, width: w, height: h });
			// Keep the folder reachable above its children, including single-child chains.
			const header = Math.min(6, h / 5);
			visit(node.children, node.found, level + 1, start, size, x, y + header, w, h - header);
			start += size;
			remaining -= node.found;
			if (horizontal) {
				x += w;
				width -= w;
			} else {
				y += h;
				height -= h;
			}
		}
	}
	visit(chart, total, 0, 0, 1, 3, 3, 214, 214);
	return tiles;
}
export function CoverageMap({ data, nav }: { data: View<"coverage">; nav: Navigation }) {
	const mode = nav.params.get("chart") ?? "Sunburst";
	const [active, highlight] = useState<string>();
	const { subtotal, chart } = data.breakdown;
	const tiles = useMemo(
		() =>
			layout(chart, subtotal.found).map((tile) => {
				const target = new URLSearchParams(nav.params);
				target.delete("offset");
				target.set(tile.node.folder ? "path" : "file", tile.node.name);
				target.set("snapshot", data.current.snapshot);
				return { ...tile, href: "?" + target };
			}),
		[chart, subtotal.found, nav.params, data.current.snapshot],
	);
	const levels = Math.max(1, ...tiles.map((t) => t.level + 1));
	const band = 72 / levels;
	const tip = tiles.find((t) => t.node.name === active)?.node;
	const basenameStart = tip ? tip.name.lastIndexOf("/") + 1 : 0;
	const open = (n: Segment) => nav.go({ [n.folder ? "path" : "file"]: n.name, snapshot: data.current.snapshot });
	const grid = mode === "Grid";
	const ring = mode === "Sunburst";
	const sum = (nodes: Segment[]) => nodes.reduce((s, n) => s + n.found, 0);
	let roots = chart;
	while (roots.length === 1 && roots[0]?.children.length && sum(roots[0].children) === roots[0].found)
		roots = roots[0].children;
	const skipped =
		subtotal.files -
		Object.entries(subtotal.counts).reduce(
			(n, [state, count]) => n + (["covered", "partial", "uncovered"].includes(state) ? count : 0),
			0,
		);
	return (
		<div className="dq-map">
			<div className="dq-tools">
				{["Sunburst", "Grid", "Icicle"].map((label) => (
					<button
						type="button"
						key={label}
						aria-pressed={label === mode}
						onClick={() => {
							nav.go({ chart: label, offset: nav.params.get("offset") ?? "" });
							highlight(undefined);
						}}
					>
						{label}
					</button>
				))}
			</div>
			{tiles.length ? (
				<div className="dq-plot">
					<svg viewBox="0 0 220 220" aria-label={mode + " by measured units"}>
						{tiles.map(({ node: n, start, span, level, x, y, width, height, href }) => {
							const label = n.name + " · " + n.hit + "/" + n.found + " · " + percent(n.percent);
							const dim =
								tip && tip.name !== n.name && !tip.name.startsWith(n.name + "/") && !n.name.startsWith(tip.name + "/");
							return (
								<a
									key={n.name}
									href={href}
									aria-label={label}
									data-highlight={active === n.name}
									data-tone={tone(n.percent)}
									style={{ opacity: dim ? 0.35 : 1 }}
									onMouseEnter={() => highlight(n.name)}
									onMouseLeave={() => highlight(undefined)}
									onFocus={() => highlight(n.name)}
									onBlur={() => highlight(undefined)}
									onClick={(e) => {
										e.preventDefault();
										open(n);
									}}
								>
									{ring ? (
										<path
											d={arc(
												start * 2 * Math.PI,
												(start + span) * 2 * Math.PI - Math.min(span, 0.000001),
												34 + (level + 1) * band + (active === n.name ? 3 : 0),
												34 + level * band,
											)}
										/>
									) : grid ? (
										<rect x={x} y={y} width={width} height={height} />
									) : (
										<rect
											x={start * 218 + 1}
											width={span * 218}
											y={(level * 200) / levels + 10}
											height={200 / levels}
										/>
									)}
								</a>
							);
						})}
						{ring && (
							<text x="110" y="115" textAnchor="middle" className="dq-total">
								{percent(subtotal.percent)}
							</text>
						)}
					</svg>
					<div className="dq-chart-info">
						{tip && (
							<div role="tooltip" aria-label={tip.name}>
								<bdi>
									{tip.name.slice(basenameStart)}
									{tip.folder && "/"}
								</bdi>
								{basenameStart > 0 && (
									<span dir="rtl">
										<bdi dir="ltr">{tip.name.slice(0, basenameStart)}</bdi>
									</span>
								)}
								<strong data-tone={tone(tip.percent)}>
									{tip.hit}/{tip.found} · {percent(tip.percent)}
								</strong>
							</div>
						)}
					</div>
					<div className="dq-legend">
						{roots.map((n) => (
							<button
								type="button"
								key={n.name}
								aria-label={`${n.name} · ${percent(n.percent)}`}
								data-tone={tone(n.percent)}
								onFocus={() => highlight(n.name)}
								onBlur={() => highlight(undefined)}
								onMouseEnter={() => highlight(n.name)}
								onMouseLeave={() => highlight(undefined)}
								onClick={() => open(n)}
							>
								<i />
								<span>
									{n.name.split("/").at(-1)}
									{n.folder ? "/" : ""}
								</span>
								<b>{percent(n.percent)}</b>
							</button>
						))}
					</div>
				</div>
			) : (
				<p className="dq-empty">No measured units in this selection.</p>
			)}
			<small>
				{subtotal.hit}/{subtotal.found} measured · {skipped} files without a measurement (
				{subtotal.counts.excluded ?? 0} excluded)
			</small>
		</div>
	);
}
