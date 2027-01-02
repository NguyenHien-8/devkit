import { useState } from "react";
import { DocumentTextIcon, FlagIcon, ListIcon } from "../../../shared/web/components/ui/icons";
import { TOKEN_CLASS, tokenizedLines } from "../../../shared/web/lib/code-tokens";
import type { View } from "./controls";

function Setting({ value }: { value: unknown }) {
	if (Array.isArray(value)) {
		return value.length
			? value.map((item) => (
					<code className="dq-tag" key={item}>
						{item}
					</code>
				))
			: "[]";
	}
	if (value && typeof value === "object") {
		if (!Object.keys(value).length) return "{}";
		return Object.entries(value).map(([name, n]) => (
			<code className="dq-tag" key={name}>
				{name} <span className="text-syntax-number">{String(n)}</span>
			</code>
		));
	}
	return (
		<code className={typeof value === "boolean" ? "text-syntax-keyword" : "text-syntax-number"}>{String(value)}</code>
	);
}

function RepositorySection({ name, value }: { name: string; value: unknown }) {
	const [open, setOpen] = useState(false);
	const count = value && typeof value === "object" ? Object.keys(value).length : undefined;
	return (
		<details onToggle={(event) => setOpen(event.currentTarget.open)}>
			<summary>
				{name.charAt(0).toUpperCase() + name.slice(1)} {count !== undefined && <span className="dq-tag">{count}</span>}
			</summary>
			{open && (
				<pre>
					<code>
						{tokenizedLines(JSON.stringify(value, null, 2), "quality.json").map((line) => (
							<span key={line.line}>
								{line.tokens.map((token) => (
									<span key={token.offset} className={token.kind ? TOKEN_CLASS[token.kind] : undefined}>
										{token.text}
									</span>
								))}
								{"\n"}
							</span>
						))}
					</code>
				</pre>
			)}
		</details>
	);
}

export function Configuration({ data }: { data: View<"configuration"> }) {
	const { gates, rules } = data.policies;
	const entries = Object.entries(rules);
	return (
		<div className="dq-config">
			<div className="dq-effective">
				<section>
					<h3>
						<ListIcon /> Effective rules <span className="dq-tag">{entries.length}</span>
					</h3>
					{entries.length ? (
						<dl>
							{entries.map(([name, value]) => (
								<div key={name}>
									<dt>
										<code>{name}</code>
									</dt>
									<dd>
										<Setting value={value} />
									</dd>
								</div>
							))}
						</dl>
					) : (
						<p>No rules for this profile.</p>
					)}
				</section>
				<section>
					<h3>
						<FlagIcon /> Effective gates <span className="dq-tag">{gates.length}</span>
					</h3>
					{gates.length ? (
						<ul>
							{gates.map((gate) => (
								<li key={`${gate.origin}:${gate.id}`}>
									<div>
										<strong>{gate.id}</strong>
										<span className="dq-tag" data-status={gate.severity === "blocking" ? "unavailable" : undefined}>
											{gate.severity}
										</span>
									</div>
									<div>
										<code>
											{gate.kind} · {gate.metric}
										</code>
										{gate.threshold !== undefined && (
											<span>
												Threshold{" "}
												<b className="text-syntax-number">
													{gate.threshold}
													{gate.kind !== "losses" && "%"}
												</b>
											</span>
										)}
										{gate.target && <code>{gate.target}</code>}
									</div>
									<small>Source · {gate.origin}</small>
								</li>
							))}
						</ul>
					) : (
						<p>No gates for this profile.</p>
					)}
				</section>
			</div>
			<h3>
				<DocumentTextIcon /> Repository settings <code>devkit/quality.json</code>
			</h3>
			{Object.entries(data.policy).map(([name, value]) => (
				<RepositorySection key={name} name={name} value={value} />
			))}
		</div>
	);
}
