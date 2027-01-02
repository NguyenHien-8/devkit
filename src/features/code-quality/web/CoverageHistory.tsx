import { useState } from "react";
import { useChartSize } from "./chart-size";
import { type Navigation, PeriodPicker, percent, type View } from "./controls";

type Points = View<"coverage">["trend"];

export function CoverageHistory({ points, nav }: { points: Points; nav: Navigation }) {
	const [active, select] = useState<string>();
	const { ref, width, height } = useChartSize();
	const items = points.toReversed().sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
	const first = Date.parse(items[0]?.at ?? "");
	const last = Date.parse(items.at(-1)?.at ?? "");
	const span = last - first;
	const measured = items.filter((p) => p.percent !== null);
	const selected = measured.find((p) => p.id === active);
	const left = 42;
	const right = width - 12;
	const x = (at: string) => (span ? left + ((right - left) * (Date.parse(at) - first)) / span : (left + right) / 2);
	const y = (value: number) => 16 + (height - 52) * (1 - value / 100);
	const day = 86400000;
	const ticks = span
		? Math.min(
				4,
				span >= day ? Math.floor(span / day) : Math.max(1, Math.floor(span / 1000)),
				Math.max(1, Math.floor((right - left) / 115)),
			)
		: 0;
	const time = new Intl.DateTimeFormat(
		undefined,
		span < day
			? { hour: "2-digit", minute: "2-digit", second: span < 300000 ? "2-digit" : undefined, hour12: false }
			: { month: "short", day: "numeric", year: span > 300 * day ? "2-digit" : undefined },
	);
	return (
		<div className="dq-trend dq-coverage-history">
			<div className="dq-tools">
				<h3>Repository coverage history</h3>
				<PeriodPicker nav={nav} />
			</div>
			{measured.length < 2 ? (
				<p>Two measured observations are needed for a trend.</p>
			) : (
				<>
					<div className="dq-readout" role="status">
						{selected ? (
							<>
								<strong>{percent(selected.percent)}</strong> · {new Date(selected.at).toLocaleString()}
								{selected.revision && <code> · {selected.revision.slice(0, 10)}</code>}
							</>
						) : (
							<>
								{measured.length} observations · {new Date(first).toLocaleDateString()}
								{new Date(first).toDateString() !== new Date(last).toDateString() &&
									" – " + new Date(last).toLocaleDateString()}
							</>
						)}
					</div>
					<svg ref={ref} aria-label="History from oldest to newest">
						{[0, 25, 50, 75, 100].map((v) => (
							<g key={v}>
								<text x={left - 9} y={y(v) + 4} textAnchor="end">
									{v}%
								</text>
								<path
									d={"M" + left + " " + y(v) + " H" + right}
									stroke="var(--line)"
									strokeDasharray={v ? "4 4" : undefined}
								/>
							</g>
						))}
						{Array.from({ length: ticks + 1 }, (_, i) => {
							const f = ticks ? i / ticks : 0.5;
							return (
								<text
									key={f}
									x={left + (right - left) * f}
									y={height - 10}
									textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"}
								>
									{time.format(first + f * span)}
								</text>
							);
						})}
						{items.map((p, i) => {
							const prior = items[i - 1];
							return (
								prior?.percent != null &&
								p.percent !== null && (
									<line
										key={p.id}
										x1={x(prior.at)}
										y1={y(prior.percent)}
										x2={x(p.at)}
										y2={y(p.percent)}
										stroke="var(--color-accent-strong)"
										strokeWidth={2.25}
									/>
								)
							);
						})}
						{selected && <path d={"M" + x(selected.at) + " 16 V" + y(0)} stroke="var(--brand)" strokeDasharray="3 4" />}
						{measured.map((p) => {
							if (p.percent === null) return null;
							const target = new URLSearchParams(nav.params);
							for (const key of ["offset", "case", "side", "file", "line"]) target.delete(key);
							if (target.get("baseline") === p.id) target.delete("baseline");
							target.set("snapshot", p.id);
							return (
								<a
									key={p.id}
									href={"?" + target}
									aria-label={
										new Date(p.at).toLocaleString() +
										" · " +
										percent(p.percent) +
										(p.revision ? " · " + p.revision.slice(0, 10) : "")
									}
									onFocus={() => select(p.id)}
									onBlur={() => select(undefined)}
									onMouseEnter={() => select(p.id)}
									onMouseLeave={() => select(undefined)}
									onClick={(e) => {
										e.preventDefault();
										nav.go({ snapshot: p.id, case: "" });
									}}
								>
									<circle cx={x(p.at)} cy={y(p.percent)} r={10} fill="transparent" />
									<circle
										cx={x(p.at)}
										cy={y(p.percent)}
										r={p.id === active ? 6 : 4.5}
										stroke="var(--color-surface)"
										strokeWidth={2}
										fill="var(--brand)"
									/>
								</a>
							);
						})}
					</svg>
				</>
			)}
		</div>
	);
}
