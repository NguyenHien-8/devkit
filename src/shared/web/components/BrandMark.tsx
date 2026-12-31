import { Link } from "react-router-dom";
import darkLogo from "../../../../.github/assets/devkit-lockup-dark.svg" with { type: "text" };
import lightLogo from "../../../../.github/assets/devkit-lockup-light.svg" with { type: "text" };
import { useWorkspace } from "../../../features/workspaces/web/contexts/WorkspaceContext";
import { useOptionalTheme } from "../contexts/ThemeContext";
import { iconButtonClass } from "./ui";

interface BrandMarkProps {
	href?: string;
	iconOnly?: boolean;
	label?: string;
	tooltipId?: string;
	onClick?: () => void;
}

// Embed both assets so local builds and static exports need no external image paths.
const logos = {
	light: "data:image/svg+xml," + encodeURIComponent(lightLogo),
	dark: "data:image/svg+xml," + encodeURIComponent(darkLogo),
};

export default function BrandMark({
	href,
	iconOnly = false,
	label = "DevKit",
	tooltipId,
	onClick,
}: BrandMarkProps = {}) {
	const theme = useOptionalTheme()?.theme ?? "light";
	const inWorkspace = useWorkspace() !== null;
	const className = iconOnly
		? iconButtonClass({ variant: "quiet", size: "md", className: "text-ink" })
		: `flex min-w-0 flex-1 items-center${href ? " rounded-control py-1 transition-colors duration-200 hover:opacity-90 focus-ring" : ""}`;

	const content = (
		<img
			src={logos[theme]}
			alt="DevKit"
			// The left square of both lockups contains the roadmap icon.
			className={iconOnly ? "size-6 shrink-0 object-cover object-left" : "h-9 w-auto object-contain object-left"}
		/>
	);

	if (!href) {
		return <div className={className}>{content}</div>;
	}

	const linkProps = {
		onClick,
		className,
		"aria-label": label,
		title: label,
		"data-tooltip-id": iconOnly ? tooltipId : undefined,
		"data-tooltip-content": iconOnly && tooltipId ? label : undefined,
	};

	if (inWorkspace) {
		return (
			<a href={href} {...linkProps}>
				{content}
			</a>
		);
	}

	return (
		<Link to={href} {...linkProps}>
			{content}
		</Link>
	);
}
