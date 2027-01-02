import { useLayoutEffect, useState } from "react";

// Keep SVG labels in CSS pixels as the sidebar and chart panels resize.
export function useChartSize() {
	const [svg, ref] = useState<SVGSVGElement | null>(null);
	const [size, setSize] = useState({ width: 400, height: 280 });
	useLayoutEffect(() => {
		if (!svg || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(([entry]) => {
			if (!entry) return;
			const { width, height } = entry.contentRect;
			if (width && height) setSize({ width, height });
		});
		observer.observe(svg);
		return () => observer.disconnect();
	}, [svg]);
	return { ref, ...size };
}
