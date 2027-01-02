import type { Dashboard } from "../services/dashboard";
export type View<K extends Dashboard["view"]> = Extract<Dashboard, { view: K }>;
export type Navigation = {
	busy?: boolean;
	params: URLSearchParams;
	go: (params: Record<string, string | number | undefined>, replace?: boolean) => void;
};
export const percent = (p?: number | null) => (p == null ? "—" : p.toFixed(2) + "%");
export function Picker({
	nav,
	field,
	label,
	values,
	empty = "All",
}: {
	nav: Navigation;
	field: string;
	label: string;
	values: (string | { label: string; value: string })[];
	empty?: string;
}) {
	const options = values.map((v) => (typeof v === "string" ? { value: v, label: v } : v));
	const current = nav.params.get(field) ?? "";
	return (
		<label>
			{label}
			<select
				title={current}
				value={current}
				onChange={(e) =>
					nav.go({
						[field]: e.target.value,
						...(["branch", "provider", "profile", "days", "revision"].includes(field) ? { historyOffset: "" } : {}),
					})
				}
			>
				<option value="">{empty}</option>
				{current && !options.some((o) => o.value === current) && <option>{current}</option>}
				{options.map((o) => (
					<option key={o.value} value={o.value}>
						{o.label}
					</option>
				))}
			</select>
		</label>
	);
}
export function Pager({
	nav,
	total,
	limit,
	field = "offset",
}: {
	nav: Navigation;
	total: number;
	limit: number;
	field?: string;
}) {
	const from = Number(nav.params.get(field) ?? 0);
	if (!from && total <= limit) return null;
	return (
		<div className="dq-tools">
			<span>
				{field === "historyOffset" ? "History · " : ""}
				{total ? from + 1 : 0}–{Math.min(from + limit, total)} of {total}
			</span>
			<button type="button" disabled={!from} onClick={() => nav.go({ [field]: Math.max(0, from - limit) })}>
				Previous
			</button>
			<button type="button" disabled={from + limit >= total} onClick={() => nav.go({ [field]: from + limit })}>
				Next
			</button>
		</div>
	);
}
export function Search({ nav, placeholder }: { nav: Navigation; placeholder: string }) {
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				nav.go({ search: String(new FormData(e.currentTarget).get("search") ?? "") });
			}}
		>
			<input
				name="search"
				type="search"
				placeholder={placeholder}
				maxLength={200}
				aria-label={placeholder}
				key={nav.params.get("search")}
				defaultValue={nav.params.get("search") ?? ""}
			/>
			<button type="submit">Search</button>
		</form>
	);
}
export function Trend({
	points,
	nav,
	field,
}: {
	points: { id: string; at: string; percent: number | null }[];
	nav: Navigation;
	field: string;
}) {
	const items = points.toReversed();
	return (
		<div className="dq-trend">
			<div className="dq-tools">
				<h3>{field === "run" ? "Pass rate" : "Repository coverage"} history</h3>
				<Picker
					nav={nav}
					field="days"
					label="Period"
					values={[7, 30, 90, 365].map((n) => ({ label: n + " days", value: String(n) }))}
				/>
			</div>
			{items.filter((p) => p.percent !== null).length < 2 ? (
				<p>Two measured observations are needed for a trend.</p>
			) : (
				<svg viewBox="0 0 460 125" aria-label="History from oldest to newest">
					{[0, 50, 100].map((v) => (
						<g key={v}>
							<text x="1" y={113 - v}>
								{v}%
							</text>
							<path d={"M40 " + (110 - v) + " H450"} stroke="var(--color-line)" />
						</g>
					))}
					{items.map((p, i) => {
						const x = 40 + (i * 405) / (items.length - 1);
						const y = 110 - (p.percent ?? 0);
						const prior = items[i - 1];
						const title = new Date(p.at).toLocaleString() + " · " + percent(p.percent);
						const target = new URLSearchParams(nav.params);
						target.set(field, p.id);
						target.delete("case");
						target.delete("offset");
						return p.percent === null ? null : (
							<g key={p.id}>
								{prior?.percent != null && (
									<line
										x1={x - 405 / (items.length - 1)}
										y1={110 - prior.percent}
										x2={x}
										y2={y}
										stroke="var(--color-accent-strong)"
										strokeWidth={2}
									/>
								)}
								<a
									href={"?" + target}
									aria-label={title}
									onClick={(e) => {
										e.preventDefault();
										nav.go({ [field]: p.id, case: "" });
									}}
								>
									<title>{title}</title>
									<circle cx={x} cy={y} r={5} fill="var(--color-accent-text)" />
								</a>
							</g>
						);
					})}
				</svg>
			)}
		</div>
	);
}
