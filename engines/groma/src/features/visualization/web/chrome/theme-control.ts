import { requireValue } from '../../../../shared/require-value.ts'
import { AUTO_THEME, isThemeMode, shownTheme, type ThemeDefinition } from '../../../settings/themes/definition.ts'
import { embeddedThemeKey } from '../../../settings/themes/devkit.ts'
import { bindPopover } from '../atoms/popover.ts'
import { THEME_STORAGE_KEY } from '../atoms/theme.ts'
import { createThemeTransition } from './motion.ts'

export interface ThemeControl {
  /** Auto, or the id of the enabled theme the person chose. */
  readonly mode: string
  /** Selects an enabled theme or Auto; pass `persist = false` for host-driven embedded theme updates. */
  select(selected: string, persist?: boolean): void
}

type ThemeStorage = Pick<Storage, 'getItem' | 'setItem'>

export function savedTheme(
  storage: Pick<Storage, 'getItem'>,
  themes: readonly ThemeDefinition[],
  embedded: boolean,
): string | undefined {
  const saved = storage.getItem(embedded ? embeddedThemeKey : THEME_STORAGE_KEY)
  return isThemeMode(saved, themes) ? saved : undefined
}

/**
 * Owns the theme dropdown, the saved choice and the system appearance behind Auto. `initial` is Auto or the id of an
 * enabled theme, as readView returns it.
 */
export function bindThemeControl(
  control: HTMLDetailsElement,
  initial: string,
  themes: readonly ThemeDefinition[],
  onChange: () => void,
  embedded: boolean,
  storage: ThemeStorage = localStorage,
  preference: MediaQueryList = matchMedia('(prefers-color-scheme: dark)'),
): ThemeControl {
  const label = requireValue(control.querySelector<HTMLElement>('.label'))
  const transition = createThemeTransition(document.body)
  let mode = initial

  const applyTheme = (): void => {
    const theme = shownTheme(mode, themes, preference.matches)
    control.dataset.themeMode = mode
    const selected =
      mode === 'devkit-dark' && !control.querySelector('.theme-option[data-theme-mode="devkit-dark"]') ? 'dark' : mode
    for (const option of control.querySelectorAll<HTMLElement>('.theme-option')) {
      const current = option.dataset.themeMode === selected
      if (current) label.textContent = option.textContent
      option.setAttribute('aria-current', String(current))
    }
    document.documentElement.dataset.theme = theme.id
  }

  const select = (selected: string, persist = true): void => {
    if (!isThemeMode(selected, themes)) return
    if (persist) {
      storage.setItem(embedded ? embeddedThemeKey : THEME_STORAGE_KEY, selected)
      if (embedded && ['devkit-light', 'devkit-dark', 'light', 'dark'].includes(selected)) {
        const scheme = shownTheme(selected, themes, preference.matches).scheme
        window.parent.postMessage({ gromaScheme: scheme }, window.location.origin)
      }
    }
    const apply = () => {
      mode = selected
      applyTheme()
      onChange()
    }
    // A host switch already has a veil over the frame. Cancel any unfinished local wash.
    transition(apply, persist && selected !== mode)
  }

  control.addEventListener('click', event => {
    const option =
      event.target instanceof Element ? event.target.closest<HTMLButtonElement>('.theme-option[data-theme-mode]') : null
    if (option === null || !control.contains(option)) return
    control.removeAttribute('open')
    requireValue(control.querySelector('summary')).focus()
    select(requireValue(option.dataset.themeMode), true)
  })

  bindPopover(control)

  preference.addEventListener('change', () => {
    if (mode === AUTO_THEME) transition(applyTheme)
  })

  applyTheme()
  return {
    get mode() {
      return mode
    },
    select,
  }
}
