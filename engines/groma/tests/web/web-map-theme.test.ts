import { expect, test } from 'bun:test'
import { runInNewContext } from 'node:vm'
import { coverTheme } from '../../src/features/export/web/sharing/metadata.ts'
import { bundledThemes } from '../../src/features/settings/themes/bundled.ts'
import { devkitThemes, embeddedThemeKey, nativeDark } from '../../src/features/settings/themes/devkit.ts'
import {
  setupThemeScript,
  THEME_STORAGE_KEY,
  themeCss,
  themeScript,
} from '../../src/features/visualization/web/atoms/theme.ts'
import { savedTheme } from '../../src/features/visualization/web/chrome/theme-control.ts'
import { readView, writeView } from '../../src/features/visualization/web/url.ts'
import { requireValue } from '../../src/shared/require-value.ts'

const themes = [...bundledThemes, ...devkitThemes, { ...nativeDark, id: 'midnight' }]

function paint(url: string, saved?: string, blocked = false) {
  const location = new URL(url, 'https://example.test')
  const embedded = location.searchParams.has('embed')
  const dataset: { theme?: string } = {}
  const window = { parent: {} }
  if (!embedded) window.parent = window
  const localStorage = {
    getItem(key: string) {
      if (blocked) throw new Error('storage denied')
      return key === (embedded ? embeddedThemeKey : THEME_STORAGE_KEY) ? (saved ?? null) : null
    },
  }
  runInNewContext(themeScript(themes), {
    URLSearchParams,
    window,
    location,
    localStorage,
    document: { documentElement: { dataset } },
  })
  return dataset.theme
}

test('new pages and the embedded shell use the same native dark palette, including covers', () => {
  expect(paint('/')).toBe('dark')
  expect(paint('/', undefined, true)).toBe('dark')
  expect(coverTheme(undefined, themes).id).toBe('dark')
  expect(coverTheme(new URL('https://example.test/architecture/auto/'), themes).id).toBe('light')
  expect(requireValue(devkitThemes.find(theme => theme.id === 'devkit-dark')).palette).toBe(nativeDark.palette)
  expect(themeCss(themes)).toContain('--paper: #0a0a0a')
})

test('saved choices respect enabled themes, host defaults and explicit publication paths on first paint', () => {
  expect(paint('/', 'light')).toBe('light')
  expect(paint('/architecture/blueprint/', 'light')).toBe('blueprint')
  expect(paint('/architecture/blueprint/?theme=auto', 'dark')).toBe('light')
  expect(paint('/?embed=devkit&theme=devkit-light', 'midnight')).toBe('midnight')
  expect(paint('/?embed=devkit&theme=blueprint&hostTheme=devkit-light', 'midnight')).toBe('blueprint')
  expect(paint('/?embed=devkit&theme=removed&hostTheme=devkit-light', 'midnight')).toBe('midnight')
  expect(paint('/?embed=devkit&theme=removed&hostTheme=devkit-light')).toBe('devkit-light')
  expect(paint('/?embed=devkit&theme=devkit-light', 'removed')).toBe('devkit-light')
  const storage = { getItem: (key: string) => (key === embeddedThemeKey ? 'blueprint' : 'light') }
  expect(savedTheme(storage, themes, true)).toBe('blueprint')
  expect(savedTheme(storage, themes, false)).toBe('light')
  expect(savedTheme(storage, devkitThemes, true)).toBeUndefined()
})

test('sharing an explicit Auto choice survives navigation with a dark default', () => {
  const world = { elements: [], relationships: [], flows: [], drafts: [], groups: [] }
  const link = new URL('https://example.test/?theme=auto')
  const view = readView(link, world, [], [], 'dark')
  link.search = writeView(view, world, [], link.pathname)
  expect(readView(link, world, [], [], 'dark').theme).toBe('auto')
})

test('setup follows enabled theme changes from the same-origin parent only', () => {
  const location = new URL('https://example.test/?embed=devkit&theme=devkit-light')
  const dataset: { theme?: string } = {}
  const parent = {}
  let receive!: (event: { origin: string; source: object; data: { gromaTheme: string } }) => void
  const window = {
    parent,
    addEventListener(type: string, fn: typeof receive) {
      if (type === 'message') receive = fn
    },
  }
  runInNewContext(setupThemeScript(devkitThemes), {
    URLSearchParams,
    window,
    location,
    document: { documentElement: { dataset } },
  })
  expect(dataset.theme).toBe('devkit-light')
  const change = { origin: location.origin, source: parent, data: { gromaTheme: 'devkit-dark' } }
  receive({ ...change, origin: 'https://other.test' })
  receive({ ...change, source: {} })
  receive({ ...change, data: { gromaTheme: 'removed' } })
  expect(dataset.theme).toBe('devkit-light')
  receive(change)
  expect(dataset.theme).toBe('devkit-dark')
})
