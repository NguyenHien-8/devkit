import { expect } from 'bun:test'
import type { ScannerSession } from '../../src/features/scanning/runtime/session.ts'
import { previewRepository } from '../../src/features/scanning/scanner.ts'

/** Declare only the domain boundaries the fixture needs. Runtime entries and source units stay inferred. */
export async function assignOwners(root: string, owners: Record<string, string>) {
  let plan = await previewRepository(root)
  expect(plan.preview.failures).toEqual([])
  const parent = plan.preview.targets.find(target => target.kind === 'system')?.id
  for (const [file, title] of Object.entries(owners)) {
    plan = await plan.assign({ files: [file], title, parent })
  }
  await plan.apply()
}

export async function approveLiveScan(session: ScannerSession, file?: string) {
  const preview = () => {
    const state = session.scanState()
    if (!state.preview) throw new Error(state.message || 'Expected a pending scan')
    return state.preview
  }
  const { id, unassigned, targets } = preview()
  if (file && unassigned.includes(file)) {
    const parent = targets.find(target => target.kind === 'system')?.id
    await session.review({ action: 'assign', id, parent, files: [file], title: 'Feature' })
  }
  await session.review({ action: 'apply', id: preview().id })
  expect(session.scanState().preview).toBeUndefined()
}
