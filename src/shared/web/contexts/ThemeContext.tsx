import { embeddedThemeKey, nativeDark } from "@devkit/architecture/themes";
import type React from "react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

type Theme = "light" | "dark";

interface ThemeContextType {
	theme: Theme;
	toggleTheme: () => void;
	selectTheme: (theme: Theme) => void;
}

const STORAGE_KEY = "devkit-theme";
const LIGHT_PAPER = "#F2F5F7";
const DARK_PAPER = nativeDark.palette.paper;
const WASH_IN_MS = 90;
const WASH_OUT_MS = 140;

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useOptionalTheme = (): ThemeContextType | undefined => {
	return useContext(ThemeContext);
};

export const useTheme = () => {
	const context = useContext(ThemeContext);
	if (context === undefined) {
		throw new Error("useTheme must be used within a ThemeProvider");
	}
	return context;
};

function readSavedTheme(): Theme | null {
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		return saved === "light" || saved === "dark" ? saved : null;
	} catch {
		return null;
	}
}

// Tailwind owns the shell surfaces. Shared text, syntax and semantic colors come from the map palette.
function installDarkPalette(): void {
	const palette = nativeDark.palette;
	const style = document.documentElement.style;
	for (const [name, value] of Object.entries({
		paper: palette.paper,
		ink: palette.ink,
		muted: palette.muted,
		hairline: palette.hairline,
		yellow: palette.diffModified,
		red: palette.diffRemoved,
		keyword: palette.syntaxKeyword,
		string: palette.syntaxString,
		number: palette.syntaxNumber,
	})) {
		style.setProperty(`--dark-${name}`, value);
	}
}

function prefersReducedMotion(): boolean {
	return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function applyRootTheme(theme: Theme): void {
	document.documentElement.classList.toggle("dark", theme === "dark");
}

function outgoingPaperColor(theme: Theme): string {
	const computed = getComputedStyle(document.documentElement).getPropertyValue("--color-paper").trim();
	if (computed) return computed;
	return theme === "dark" ? DARK_PAPER : LIGHT_PAPER;
}

interface ThemeProviderProps {
	children: React.ReactNode;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({ children }) => {
	const transitionRef = useRef<{ cancel: () => void } | null>(null);
	const [theme, setTheme] = useState<Theme>(() => readSavedTheme() ?? "dark");
	const targetThemeRef = useRef<Theme>(theme);

	useLayoutEffect(installDarkPalette, []);

	useLayoutEffect(() => {
		targetThemeRef.current = theme;
		applyRootTheme(theme);
	}, [theme]);

	// The viewer already animates its own selection. Follow it without a second wash.
	const selectTheme = useCallback((next: Theme) => {
		transitionRef.current?.cancel();
		transitionRef.current = null;
		targetThemeRef.current = next;
		setTheme(next);
		try {
			localStorage.setItem(STORAGE_KEY, next);
		} catch {
			// A restricted browser can still select a theme for this session.
		}
	}, []);

	useEffect(() => () => transitionRef.current?.cancel(), []);

	const toggleTheme = useCallback(() => {
		transitionRef.current?.cancel();
		transitionRef.current = null;

		const outgoing = targetThemeRef.current;
		const next: Theme = outgoing === "light" ? "dark" : "light";
		targetThemeRef.current = next;
		try {
			localStorage.setItem(STORAGE_KEY, next);
		} catch {
			// Ignore storage failures in restricted contexts.
		}

		const commitTheme = () => {
			if (next === theme) return;
			// A cancelled wash must leave the viewer's saved choice intact.
			try {
				localStorage.removeItem(embeddedThemeKey);
			} catch {
				// The shell can still switch when storage is restricted.
			}
			applyRootTheme(next);
			setTheme(next);
		};

		const body = document.body;
		const canAnimate =
			Boolean(body) &&
			typeof body.animate === "function" &&
			typeof window.requestAnimationFrame === "function" &&
			!prefersReducedMotion();

		if (!canAnimate) {
			commitTheme();
			return;
		}

		const veil = document.createElement("div");
		veil.id = "theme-fade";
		veil.className = "ui-theme-fade";
		veil.setAttribute("aria-hidden", "true");
		const paper = outgoingPaperColor(outgoing);
		veil.style.background = paper;
		veil.style.background = `color-mix(in srgb, ${paper} 85%, transparent)`;
		body.appendChild(veil);

		let cancelled = false;
		let frame = 0;
		let currentAnimation: Animation | null = null;

		const cleanup = () => {
			if (frame) cancelAnimationFrame(frame);
			currentAnimation?.cancel();
			veil.remove();
		};

		const cancel = () => {
			cancelled = true;
			cleanup();
		};
		transitionRef.current = { cancel };

		const washIn = veil.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: WASH_IN_MS,
			easing: "ease-in",
			fill: "forwards",
		});
		currentAnimation = washIn;

		washIn.finished
			.then(() => {
				if (cancelled) return;
				commitTheme();
				frame = requestAnimationFrame(() => {
					frame = 0;
					if (cancelled) return;
					const washOut = veil.animate([{ opacity: 1 }, { opacity: 0 }], {
						duration: WASH_OUT_MS,
						easing: "ease-out",
						fill: "forwards",
					});
					currentAnimation = washOut;
					washOut.finished
						.then(() => {
							if (!cancelled && transitionRef.current?.cancel === cancel) {
								transitionRef.current = null;
							}
							cleanup();
						})
						.catch(() => {
							cleanup();
						});
				});
			})
			.catch(() => {
				cleanup();
			});
	}, [theme]);

	return <ThemeContext.Provider value={{ theme, toggleTheme, selectTheme }}>{children}</ThemeContext.Provider>;
};
