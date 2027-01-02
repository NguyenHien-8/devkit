import { useMemo, useState } from "react";
import type { Segment } from "../domain/explorer";
import { useChartSize } from "./chart-size";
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
// Split near half the measured weight along the longer edge. Leave omitted
// weight unallocated rather than inflating the last visible sibling.
function layout(chart: Segment[], total: number, width: number, height: number) {
	const tiles: Tile[] = [];
	function visit(
		nodes: Segment[],
		weight: number,
		level: number,
		start: number,
		x: number,
		y: number,
		w: number,
		h: number,
	) {
		const node = nodes[0];
		if (!node || !weight) return;
		const horizontal = w >= h;
		if (nodes.length === 1) {
			const ratio = node.found / weight;
			const width = horizontal ? w * ratio : w;
			const height = horizontal ? h : h * ratio;
			tiles.push({ node, level, start, span: node.found / total, x, y, width, height });
			const header = Math.min(18, height / 5);
			visit(node.children, node.found, level + 1, start, x, y + header, width, height - header);
			return;
		}
		let split = 1;
		let sum = node.found;
		for (const next of nodes.slice(1, -1)) {
			if (Math.abs(weight / 2 - sum - next.found) >= Math.abs(weight / 2 - sum)) break;
			sum += next.found;
			split++;
		}
		const cut = sum / weight;
		visit(nodes.slice(0, split), sum, level, start, x, y, horizontal ? w * cut : w, horizontal ? h : h * cut);
		visit(
			nodes.slice(split),
			weight - sum,
			level,
			start + sum / total,
			horizontal ? x + w * cut : x,
			horizontal ? y : y + h * cut,
			horizontal ? w * (1 - cut) : w,
			horizontal ? h : h * (1 - cut),
		);
	}
	visit(chart, total, 0, 0, 0, 0, width, height);
	return tiles;
}

function tileLabel(n: Segment, width: number, height: number) {
	const chars = Math.floor((width - 12) / 7);
	if (chars < 4 || height < 16) return null;
	const name = n.name.slice(n.name.lastIndexOf("/") + 1) + (n.folder ? "/" : "");
	if (name.length <= chars) return name;
	const stem = name.replace(/\.[^.]+$/, "");
	return stem.length <= chars ? stem : name.slice(0, chars - 1) + "…";
}
export function CoverageMap({ data, nav }: { data: View<"coverage">; nav: Navigation }) {
	const size = useChartSize();
	const mode = nav.params.get("chart") ?? "Sunburst";
	const [active, highlight] = useState<string>();
	const { subtotal, chart } = data.breakdown;
	const tiles = useMemo(
		() =>
			layout(chart, subtotal.found, size.width, size.height).map((tile) => {
				const target = new URLSearchParams(nav.params);
				target.delete("offset");
				target.set(tile.node.folder ? "path" : "file", tile.node.name);
				target.set("snapshot", data.current.snapshot);
				return { ...tile, href: "?" + target };
			}),
		[chart, subtotal.found, size.width, size.height, nav.params, data.current.snapshot],
	);
	const levels = Math.max(1, ...tiles.map((t) => t.level + 1));
	const band = 64 / levels;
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
					<svg ref={size.ref} viewBox={ring ? "0 0 220 220" : undefined} aria-label={mode + " by measured units"}>
						{tiles.map(({ node: n, start, span, level, x, y, width, height, href }) => {
							const box = grid
								? { x, y, width, height }
								: {
										x: start * size.width,
										y: (level * size.height) / levels,
										width: span * size.width,
										height: size.height / levels,
									};
							const labelHeight = grid && n.children.length ? Math.min(18, height / 5) : box.height;
							const caption = ring ? null : tileLabel(n, box.width, labelHeight);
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
									data-dim={dim}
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
												40 + (level + 1) * band + (active === n.name ? 3 : 0),
												40 + level * band,
											)}
										/>
									) : (
										<>
											<rect {...box} rx={2} />
											{caption && (
												<text className="dq-tile-label" x={box.x + 6} y={box.y + labelHeight / 2 + 4}>
													{caption}
												</text>
											)}
										</>
									)}
								</a>
							);
						})}
						{ring && (
							<>
								<text x="110" y="109" textAnchor="middle" className="dq-total">
									{percent(subtotal.percent)}
								</text>
								<text x="110" y="123" textAnchor="middle" className="dq-count">
									{subtotal.hit}/{subtotal.found}
								</text>
							</>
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
