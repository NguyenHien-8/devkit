import { requireValue } from '../../../shared/require-value.ts'
import { bundledTheme } from './bundled.ts'
import { themeDefinition } from './definition.ts'

/** Shared by the embedded live viewer, setup screen and published snapshots. */
export const nativeDark = requireValue(bundledTheme('dark'))
export const embeddedThemeKey = 'devkit-map-theme'

export const devkitThemes = [
  themeDefinition(
    'devkit-light',
    {
      title: 'DevKit Light',
      scheme: 'light',
      chromeOpacity: 0.82,
      palette: {
        paper: '#FFFFFF',
        ink: '#0E3149',
        muted: '#54687A',
        accentText: '#00717A',
        highlight: '#008A93',
        highlightText: '#00717A',
        hairline: '#D6DEE5',
        hover: 'rgba(14, 49, 73, 0.05)',
        line: '#7D95A8',
        hatch: '#C3CFD9',
        syntaxComment: '#54687A',
        syntaxFunction: '#00717A',
        syntaxKeyword: '#2461E6',
        syntaxNumber: '#C0400C',
        syntaxString: '#0E7B54',
        syntaxType: '#2461E6',
        diffAdded: '#008A93',
        diffModified: '#8A5200',
        diffRemoved: '#B3261E',
        colors: {
          red: '#C93B2B',
          orange: '#D96A1B',
          yellow: '#B88700',
          blue: '#2461E6',
          violet: '#6E4ED4',
          pink: '#C43C8A',
        },
      },
    },
    'DevKit light',
  ),
  { ...nativeDark, id: 'devkit-dark', title: 'DevKit Dark' },
]
