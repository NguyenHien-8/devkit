import { expect, test } from 'bun:test'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { writes } from '../../src/features/authoring/authoring.ts'
import { okfFixtureRoot, withFixture } from '../support/helpers.ts'

/** Every architecture record of a project with its text. */
async function records(root: string): Promise<Map<string, string>> {
  const names = await readdir(path.join(root, 'groma'), { recursive: true })
  const markdown = names.filter(name => name.endsWith('.md')).sort()
  return new Map(
    await Promise.all(
      markdown.map(
        async name => [name.replaceAll('\\', '/'), await readFile(path.join(root, 'groma', name), 'utf8')] as const,
      ),
    ),
  )
}

test.concurrent('creating and removing a draft leave an ordinary note alone', async () => {
  await withFixture(okfFixtureRoot, async root => {
    await writeFile(path.join(root, 'groma/drafts/notes.md'), '# My note\n')
    const before = await records(root)
    await expect(writes.draft(root, '---\ntitle: Notes\n---\nPublish reviews.\n')).rejects.toThrow('notes.md')
    await expect(writes.remove(root, { id: 'notes' })).rejects.toThrow('notes')
    expect(await records(root)).toEqual(before)
  })
})

test.concurrent('accepting a planned part refuses an occupied record path before changing the plan', async () => {
  await withFixture(okfFixtureRoot, async root => {
    await writeFile(path.join(root, 'groma/externals/pay.md'), '# My note\n')
    await writes.draft(root, '---\ntitle: Payment plan\n---\n## Parts\n- **Pay** (external system)\n')
    await writes.approve(root, { id: 'payment-plan' })
    const before = await records(root)
    await expect(writes.accept(root, { id: 'pay' })).rejects.toThrow('pay.md')
    expect(await records(root)).toEqual(before)
  })
})
