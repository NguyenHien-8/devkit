import { expect, test } from 'bun:test'
import { JSDOM } from 'jsdom'
import type { ScanPreview } from '../../src/features/scanning/reconciliation/scan-plan.ts'
import type { ScanAction } from '../../src/features/scanning/runtime/session.ts'
import { bindScanReview, scanDialog } from '../../src/features/visualization/web/scan-review.ts'

test('scan dialog groups files, keeps scanner text inert and sends only the reviewed approval token', async () => {
  const dom = new JSDOM(`<button id="scan-open">Scan</button>${scanDialog}`)
  const { document } = dom.window
  const dialog = document.querySelector('dialog')!
  dialog.showModal = () => {
    dialog.open = true
  }
  const requests: unknown[] = []
  let preview: ScanPreview | undefined
  bindScanReview(document, async (path, input) => {
    expect(path).toBe('scan')
    const action = input as ScanAction | undefined
    if (action) requests.push(action)
    if (action?.action === 'scan') {
      preview = {
        id: 'first',
        added: [],
        updated: [],
        removed: [],
        unassigned: ['a.ts', 'b.ts'],
        failures: [],
        conflicts: ['<img src=x>'],
        assignments: [],
        targets: [{ id: 'api', title: 'API', kind: 'component' }],
      }
    } else if (action?.action === 'assign') {
      preview = { ...preview!, id: 'second', assignments: [action], updated: ['api.md'], unassigned: [] }
    } else if (action?.action === 'apply') preview = undefined
    return { autoApply: false, live: true, busy: false, message: preview ? 'Review' : 'Ready', scanners: [], preview }
  })
  const click = async (selector: string) => {
    document.querySelector<HTMLElement>(selector)!.click()
    await Promise.resolve()
  }
  try {
    await click('#scan-open')
    expect(dialog.open).toBe(true)
    expect(document.querySelector<HTMLInputElement>('#scan-auto')!.checked).toBe(false)
    await click('#scan-run')
    expect(dialog.querySelector('img')).toBeNull()
    expect(dialog.textContent).toContain('<img src=x>')
    expect(dialog.querySelector<HTMLButtonElement>('#scan-apply')!.disabled).toBe(true)
    const select = dialog.querySelector('select')!
    select.value = 'api'
    select.dispatchEvent(new dom.window.Event('change'))
    for (const box of dialog.querySelectorAll<HTMLInputElement>('#scan-list input[type=checkbox]')) box.click()
    await click('#scan-list button')
    expect(requests.at(-1)).toEqual({ action: 'assign', files: ['a.ts', 'b.ts'], owner: 'api', id: 'first' })
    expect(dialog.textContent).toContain('api.md')
    await click('#scan-apply')
    expect(requests.at(-1)).toEqual({ action: 'apply', id: 'second' })
    expect(dialog.querySelector('#scan-list')!.textContent).toBe('')
    preview = {
      id: 'partial',
      added: ['web.md'],
      updated: [],
      removed: [],
      unassigned: [],
      failures: ['API unavailable'],
      conflicts: [],
      assignments: [],
      targets: [],
    }
    await click('#scan-open')
    expect(dialog.textContent).toContain('API unavailable')
    expect(dialog.querySelector('#scan-apply')!.textContent).toBe('Apply healthy additions only')
    await click('#scan-apply')
    expect(requests.at(-1)).toEqual({ action: 'apply', id: 'partial' })
  } finally {
    dialog.dispatchEvent(new dom.window.Event('close'))
    dom.window.close()
  }
})
