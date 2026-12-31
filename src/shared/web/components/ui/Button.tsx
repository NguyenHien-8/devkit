import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { type ButtonVariant, buttonClass, type ControlSize } from "./controls";
import { SpinnerIcon } from "./icons";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	loading?: boolean;
	leadingIcon?: ReactNode;
	trailingIcon?: ReactNode;
	ref?: Ref<HTMLButtonElement>;
}

export function Button({
	variant = "secondary",
	size = "md",
	active = false,
	loading = false,
	leadingIcon,
	trailingIcon,
	type = "button",
	disabled,
	className,
	children,
	ref,
	...rest
}: ButtonProps) {
	const spinnerSize = size === "sm" ? "size-3 shrink-0" : "size-3.5 shrink-0";
	const mergedClassName = [loading ? "disabled:opacity-85" : "", className].filter(Boolean).join(" ") || undefined;
	return (
		<button
			ref={ref}
			type={type}
			disabled={disabled || loading}
			aria-busy={loading || undefined}
			data-loading={loading ? "true" : undefined}
			className={buttonClass({ variant, size, active, className: mergedClassName })}
			{...rest}
		>
			{loading ? <SpinnerIcon className={spinnerSize} /> : leadingIcon}
			{children}
			{trailingIcon}
		</button>
	);
}

interface LinkStyle {
	variant?: ButtonVariant;
	size?: ControlSize;
	active?: boolean;
	leadingIcon?: ReactNode;
	trailingIcon?: ReactNode;
	ref?: Ref<HTMLAnchorElement>;
}

export type ButtonLinkProps = LinkProps & LinkStyle;
export type ButtonAnchorProps = AnchorHTMLAttributes<HTMLAnchorElement> & LinkStyle;

function styledLinkProps<T extends ButtonLinkProps | ButtonAnchorProps>({
	variant = "secondary",
	size = "md",
	active = false,
	leadingIcon,
	trailingIcon,
	className,
	children,
	...rest
}: T) {
	return {
		...rest,
		className: buttonClass({ variant, size, active, className }),
		children: (
			<>
				{leadingIcon}
				{children}
				{trailingIcon}
			</>
		),
	};
}

export function ButtonLink(props: ButtonLinkProps) {
	return <Link {...styledLinkProps(props)} />;
}

export function ButtonAnchor(props: ButtonAnchorProps) {
	return <a {...styledLinkProps(props)} />;
}

export default Button;
