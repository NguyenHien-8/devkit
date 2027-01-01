import { GROMA_ACCENT } from '../../../../shared/brand.ts'
import { COLOR_NAMES } from '../../../../shared/colors.ts'
import { bundledThemes } from '../../../settings/themes/bundled.ts'
import { AUTO_THEME, shownTheme, type ThemeDefinition } from '../../../settings/themes/definition.ts'
import { embeddedThemeKey } from '../../../settings/themes/devkit.ts'
import { mixColour } from '../../../settings/themes/mix.ts'

/** Shared typography for the interactive map and its published cover. */
export const webFontFamily = "'DejaVu Sans Mono', monospace"

/** Brand signals shared by every theme. */
export const accent = GROMA_ACCENT
/** Dark foreground for saturated accent and work-marker surfaces. */
export const onColour = '#020B12'

/** One theme as the CSS variables the page and the map read. */
export function cssBlock({ palette, chromeOpacity, scheme }: ThemeDefinition): string {
  return `
  --light-logo: ${scheme === 'light' ? 'inline' : 'none'};
  --dark-logo: ${scheme === 'dark' ? 'inline' : 'none'};
  --paper: ${palette.paper};
  --ink: ${palette.ink};
  --muted: ${palette.muted};
  --hairline: ${palette.hairline};
  --hover: ${palette.hover};
  --accent: ${accent};
  --accent-text: ${palette.accentText};
  --highlight: ${palette.highlight};
  --highlight-text: ${palette.highlightText};
  --on-colour: ${onColour};
  --map-line: ${palette.line};
  --map-hatch: ${palette.hatch};
  --syntax-comment: ${palette.syntaxComment};
  --syntax-function: ${palette.syntaxFunction};
  --syntax-keyword: ${palette.syntaxKeyword};
  --syntax-number: ${palette.syntaxNumber};
  --syntax-string: ${palette.syntaxString};
  --syntax-type: ${palette.syntaxType};
  --diff-added: ${palette.diffAdded};
  --diff-modified: ${palette.diffModified};
  --diff-removed: ${palette.diffRemoved};
  --map-grid: ${mixColour(palette.paper, palette.line, 0.12)};
  --map-grid-major: ${mixColour(palette.paper, palette.line, 0.2)};
  --chrome-surface: color-mix(in srgb, var(--paper) ${Math.round(chromeOpacity * 100)}%, transparent);
${COLOR_NAMES.map(name => `  --color-${name}: ${palette.colors[name]};`).join('\n')}
`
}

/** Where the browser keeps the theme a person last chose on a map. */
export const THEME_STORAGE_KEY = 'groma.theme'

function mergedSetupThemes(extraThemes: readonly ThemeDefinition[] = []): ThemeDefinition[] {
  if (extraThemes.length === 0) return [...bundledThemes]
  const extraIds = new Set(extraThemes.map(theme => theme.id))
  return [...bundledThemes.filter(theme => !extraIds.has(theme.id)), ...extraThemes]
}

export function defaultTheme(themes: readonly ThemeDefinition[]): ThemeDefinition {
  return shownTheme('dark', themes, true)
}

export function themeCss(themes: readonly ThemeDefinition[]): string {
  const fallback = defaultTheme(themes)
  return [
    `:root { ${cssBlock(fallback)} color-scheme: ${fallback.scheme}; }`,
    ...themes.map(theme => `[data-theme="${theme.id}"] { ${cssBlock(theme)} color-scheme: ${theme.scheme}; }`),
  ].join('\n')
}

export function setupThemesCss(extraThemes: readonly ThemeDefinition[] = []): string {
  return themeCss(mergedSetupThemes(extraThemes))
}

/** Resolve the first paint before the map bundle loads. Only enabled IDs can reach the DOM. */
export function themeScript(themes: readonly ThemeDefinition[], setup = false): string {
  const ids = JSON.stringify(themes.map(theme => theme.id)).replaceAll('<', '\\u003c')
  const index = (theme: ThemeDefinition) => themes.indexOf(theme)
  return `(() => {
    const ids = ${ids};
    const params = new URLSearchParams(location.search);
    const embedded = window.parent !== window && params.get('embed') === 'devkit';
    const allowed = id => ids.includes(id) || id === 'auto';
    const apply = (host, linked) => {
      let saved;
      try { saved = localStorage.getItem(embedded ? '${embeddedThemeKey}' : '${THEME_STORAGE_KEY}'); } catch {}
      const path = location.pathname.match(/\\/architecture\\/([^/]+)\\/?$/)?.[1];
      const mode = (embedded ? [linked,saved,host] : [host,path,saved]).find(allowed);
      const auto = window.matchMedia?.('(prefers-color-scheme: dark)').matches
        ? ids[${index(shownTheme(AUTO_THEME, themes, true))}] : ids[${index(shownTheme(AUTO_THEME, themes, false))}];
      document.documentElement.dataset.theme = mode === 'auto' ? auto : mode || ids[${index(defaultTheme(themes))}];
    };
    if (embedded && params.has('hostTheme')) apply(params.get('hostTheme'), params.get('theme'));
    else apply(params.get('theme'));
    ${
      setup
        ? `if (embedded) window.addEventListener('message', event => {
      if (event.source !== window.parent || event.origin !== location.origin) return;
      if (allowed(event.data?.gromaTheme)) apply(event.data.gromaTheme);
    });`
        : ''
    }
  })();`
}

export function setupThemeScript(extraThemes: readonly ThemeDefinition[] = []): string {
  return themeScript(mergedSetupThemes(extraThemes), true)
}
