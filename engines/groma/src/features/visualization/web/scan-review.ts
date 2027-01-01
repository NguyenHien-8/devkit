import { requireValue } from '../../../shared/require-value.ts'
import type { ScanAction, ScannerSession } from '../../scanning/runtime/session.ts'
import { responseJson } from './data.ts'

type State = ReturnType<ScannerSession['scanState']>

export const scanDialog = `
<dialog id="scan-review" aria-labelledby="scan-heading">
  <div class="scan-row"><h2 id="scan-heading">Preview Changes</h2><button class="chrome-button" id="scan-close">Close</button></div>
  <div class="scan-row">
    <button class="chrome-button" id="scan-run">Scan</button>
    <label><input type="checkbox" id="scan-live"> Live Scan</label>
    <label><input type="checkbox" id="scan-auto"> Auto Apply</label>
  </div>
  <p>Live Scan previews source edits. Auto Apply saves future live changes for this project during this session.</p>
  <div id="scan-message" role="status"></div>
  <div id="scan-list"></div>
  <div class="scan-row"><button class="chrome-button" id="scan-discard">Discard</button>
    <button class="chrome-button" id="scan-apply">Apply Changes</button></div>
</dialog>`

export const scanCss = `
#scan-review { width:min(660px,86vw); max-height:82dvh; padding:20px; color:var(--ink); background:var(--paper);
  border:1px solid var(--hairline); border-radius:var(--chrome-radius); font:14px/1.5 system-ui; }
#scan-review::backdrop { background:rgb(0 0 0 / .42); }
#scan-review h2 { margin:0 auto 0 0; font-size:19px; }
#scan-review p { color:var(--muted); margin:8px 0 16px; }
#scan-review .scan-row { display:flex; gap:12px; align-items:center; flex-wrap:wrap; }
#scan-review .scan-row + .scan-row { margin-top:18px; }
#scan-review .chrome-button { color:var(--ink); }
#scan-review .chrome-button:disabled { cursor:default; opacity:.48; }
#scan-review #scan-apply { background:var(--accent); color:var(--on-colour); }
#scan-review #scan-run { margin-right:auto; }
#scan-message { font-weight:600; }
#scan-list { margin:12px 0; border-block:1px solid var(--hairline); overflow-wrap:anywhere; }
#scan-list summary { padding:8px 0; cursor:pointer; font-weight:600; }
#scan-list label, #scan-list div { display:block; padding:4px; }
#scan-list select, #scan-list input[type=text] { max-width:100%; margin:4px; padding:6px;
  background:var(--paper); color:var(--ink); border:1px solid var(--hairline); border-radius:6px; }
#scan-apply { margin-left:auto; }
`

function assignmentControls(
  group: HTMLElement,
  preview: NonNullable<State['preview']>,
  submit: (input: ScanAction) => void,
) {
  const document = group.ownerDocument
  const target = document.createElement('select')
  target.setAttribute('aria-label', 'Component or parent')
  const { Option } = requireValue(document.defaultView)
  target.add(new Option('Choose an owner...', ''))
  const name = document.createElement('input')
  name.type = 'text'
  name.placeholder = 'New component title'
  name.setAttribute('aria-label', name.placeholder)
  name.hidden = true
  for (const { id, title, kind } of preview.targets) {
    target.add(new Option(`${kind === 'component' ? 'Assign to' : 'Create under'} ${title} (${id})`, id))
  }
  target.onchange = () => {
    name.hidden = preview.targets.find(item => item.id === target.value)?.kind === 'component'
  }
  const assign = document.createElement('button')
  assign.className = 'chrome-button'
  assign.textContent = 'Group selected files'
  assign.onclick = () => {
    const files = Array.from(group.querySelectorAll<HTMLInputElement>('input:checked'), item => item.value)
    submit({
      action: 'assign',
      files,
      ...(name.hidden ? { owner: target.value } : { title: name.value, parent: target.value }),
    })
  }
  group.append(target, name, assign)
}

export function bindScanReview(document: Document, send = responseJson<State>) {
  const dialog = document.querySelector<HTMLDialogElement>('#scan-review')
  if (!dialog) return
  const button = (id: string) => requireValue(document.querySelector<HTMLButtonElement>(`#scan-${id}`))
  const list = requireValue(dialog.querySelector<HTMLElement>('#scan-list'))
  const message = requireValue(dialog.querySelector<HTMLElement>('#scan-message'))
  const live = requireValue(dialog.querySelector<HTMLInputElement>('#scan-live'))
  const auto = requireValue(dialog.querySelector<HTMLInputElement>('#scan-auto'))
  let id: string | undefined
  let posting = false
  let timer: ReturnType<typeof setTimeout>

  function paint({ preview, busy, scanners, ...state }: State) {
    live.checked = state.live
    auto.checked = state.autoApply
    auto.disabled = !live.checked || busy
    live.disabled = button('run').disabled = busy
    button('discard').disabled = busy || !preview
    const count = preview ? preview.added.length + preview.updated.length + preview.removed.length : 0
    button('apply').disabled = busy || !count
    button('apply').textContent = preview?.failures.length && count ? 'Apply healthy additions only' : 'Apply Changes'
    message.textContent = busy
      ? `Scanning... ${scanners.join(', ')}`
      : state.message || 'Scan to review changes before saving.'
    if (id === preview?.id) return
    id = preview?.id
    list.replaceChildren()
    if (!preview) return
    if (!count && !preview.failures.length) list.append('No architecture records changed.')
    const grouped = preview.assignments.map(item => `${item.title ?? item.owner} — ${item.files.join(', ')}`)
    const sections = {
      Failures: preview.failures,
      Conflicts: preview.conflicts,
      Added: preview.added,
      Updated: preview.updated,
      Removed: preview.removed,
      Grouped: grouped,
      Unassigned: preview.unassigned,
    }
    for (const [title, rows] of Object.entries(sections)) {
      if (!rows.length) continue
      const section = document.createElement('details')
      section.open = ['Failures', 'Conflicts', 'Removed'].includes(title)
      const heading = document.createElement('summary')
      heading.textContent = `${title} (${rows.length})`
      section.append(heading)
      if (title === 'Unassigned') assignmentControls(section, preview, submit)
      for (const row of rows) {
        const line = document.createElement(title === 'Unassigned' ? 'label' : 'div')
        if (title === 'Unassigned') {
          const check = document.createElement('input')
          check.type = 'checkbox'
          check.value = row
          line.append(check)
        }
        line.append(row)
        section.append(line)
      }
      list.append(section)
    }
  }

  function request(input?: ScanAction) {
    return send('scan', input && { ...input, id })
  }

  async function submit(input?: ScanAction) {
    if (posting) return
    clearTimeout(timer)
    if (input) {
      posting = true
      live.disabled = auto.disabled = true
      requireValue(dialog).setAttribute('aria-busy', 'true')
      message.textContent = input.action === 'scan' ? 'Scanning source files...' : 'Processing...'
      for (const control of requireValue(dialog).querySelectorAll<HTMLButtonElement>('button:not(#scan-close)'))
        control.disabled = true
    }
    try {
      const state = await request(input)
      if (!input && posting) return
      paint(state)
      if (requireValue(dialog).open) timer = setTimeout(() => submit(), 1800)
    } catch (error) {
      const state = await request().catch(() => undefined)
      if (state) paint(state)
      message.textContent = error instanceof Error ? error.message : String(error)
    } finally {
      if (input) {
        posting = false
        requireValue(dialog).removeAttribute('aria-busy')
        for (const control of list.querySelectorAll('button')) control.disabled = false
      }
    }
  }

  button('open').onclick = () => {
    dialog.showModal()
    void submit()
  }
  button('close').onclick = () => dialog.close()
  dialog.onclose = () => clearTimeout(timer)
  dialog.onkeydown = event => event.stopPropagation()
  live.onchange = auto.onchange = () => submit({ action: 'settings', live: live.checked, autoApply: auto.checked })
  for (const action of ['scan', 'apply', 'discard'] as const)
    button(action === 'scan' ? 'run' : action).onclick = () => submit({ action })
}
