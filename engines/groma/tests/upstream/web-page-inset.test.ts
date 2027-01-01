import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { bundledThemes } from '../../src/features/settings/themes/bundled.ts'
import { renderPage } from '../../src/features/visualization/web/page.ts'
import type { WebBootPayload } from '../../src/features/visualization/web/payload.ts'
import { readView, writeView } from '../../src/features/visualization/web/url.ts'
import { requireValue } from '../../src/shared/require-value.ts'

const payload = {
  project: { title: 'Shop' },
  world: { elements: [], relationships: [], groups: [], flows: [], drafts: [] },
  work: { items: [] },
  pins: [],
  revisions: [],
  revision: null,
  delivery: { kind: 'live' },
  themes: bundledThemes,
} as unknown as WebBootPayload

const body = (url?: string) =>
  requireValue(renderPage(payload, url === undefined ? undefined : new URL(url)).match(/<body[^>]*>/))[0]

test.concurrent('an embedding page keeps its inset when a synchronized view is reloaded', () => {
  const url = new URL('http://localhost:4747/?inset=32')
  const initialBody = body(url.href)
  assert.equal(initialBody, '<body data-delivery="live" style="--chrome-inset:32px">')
  const view = readView(url, payload.world, [])
  url.search = writeView({ ...view, theme: 'dark', hudVisible: false }, payload.world, [], url.pathname)
  assert.equal(url.searchParams.get('inset'), '32')
  assert.equal(body(url.href), initialBody)
})

test.concurrent('the page keeps its usual layout without a usable inset', () => {
  for (const url of [
    undefined,
    'http://localhost:4747/',
    'http://localhost:4747/?inset=0',
    'http://localhost:4747/?inset=-8',
    'http://localhost:4747/?inset=1.5',
    'http://localhost:4747/?inset=wide',
  ]) {
    assert.equal(body(url), '<body data-delivery="live">')
    const reloaded = new URL(url ?? 'http://localhost:4747/')
    reloaded.search = writeView(readView(reloaded, payload.world, []), payload.world, [], reloaded.pathname)
    assert.equal(reloaded.searchParams.has('inset'), false)
    assert.equal(body(reloaded.href), '<body data-delivery="live">')
  }
})
