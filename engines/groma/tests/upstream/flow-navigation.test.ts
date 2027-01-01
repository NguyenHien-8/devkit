import { expect, test } from 'bun:test'
import path from 'node:path'
import { loadTerminalModel } from '../../src/app/view-host.ts'
import type { WorkItem } from '../../src/features/model/types.ts'
import { viewerTheme } from '../../src/features/visualization/tui/atoms/theme.ts'
import { toggleFlow } from '../../src/features/visualization/tui/flow-navigation.ts'
import { detailsContentWidth } from '../../src/features/visualization/tui/layout.ts'
import { rolesOf } from '../../src/features/visualization/tui/map/lit.ts'
import type { Zoom } from '../../src/features/visualization/tui/map/zoom.ts'
import { initialState, reduceViewer, type ViewerState } from '../../src/features/visualization/tui/navigation.ts'
import { litOf } from '../../src/features/visualization/tui/navigation-lit.ts'
import { shownMap } from '../../src/features/visualization/tui/navigation-map.ts'
import { shownFlow } from '../../src/features/visualization/tui/navigation-selection.ts'
import { taskRecordView } from '../../src/features/visualization/tui/panes/details.ts'
import { pinsOf } from '../../src/features/work/pins.ts'
import { openWorkTask } from '../../src/features/work/tui/work/navigation.ts'
import { requireValue } from '../../src/shared/require-value.ts'
import { SCREEN, withFixture } from '../../tests/support/helpers.ts'

const fixture = path.resolve(import.meta.dir, '../../test/fixtures/flows')

test.concurrent('flow reading, endpoint inspection and return retain the authored step and membership', async () => {
  const model = await withFixture(fixture, loadTerminalModel)
  let state = toggleFlow(initialState(model, SCREEN), 'process-request')
  expect(state.flowReading).toBe(true)
  state = reduceViewer(model, state, 'down')
  state = reduceViewer(model, state, 'down')
  expect(state.actionStep).toBe(1)
  const { relationshipIds } = requireValue(litOf(model, state))
  state = reduceViewer(model, state, 'enter')
  expect(state.currentId).toBe('worker')
  expect(state.flowReading).toBe(false)
  expect(state.actionStep).toBe(1)
  state = reduceViewer(model, state, 'dismiss')
  expect(state.flowReading).toBe(true)
  expect(state.actionStep).toBe(1)
  expect(requireValue(litOf(model, state)).relationshipIds).toEqual(relationshipIds)
  state = reduceViewer(model, state, 'left')
  expect(state.currentId).toBe('entry')
  state = reduceViewer(model, state, 'dismiss')
  state = reduceViewer(model, state, 'up')
  state = reduceViewer(model, state, 'up')
  expect(state.actionStep).toBeUndefined()
  state = reduceViewer(model, state, 'clear-action')
  expect(state.activeActionId).toBeUndefined()
  expect(state.flowReading).toBe(false)
})

test.concurrent('stepping a flow moves nothing on the map and marks each end of the step where the zoom draws it', async () => {
  const model = await withFixture(fixture, loadTerminalModel)
  const before = { ...initialState(model, SCREEN), currentId: 'journal' }
  const opened = toggleFlow(before, 'process-request')
  const second = reduceViewer(model, reduceViewer(model, opened, 'step-action'), 'step-action')
  for (const { zoom, camera, currentId } of [opened, second]) {
    expect({ zoom, camera, currentId }).toEqual({ zoom: before.zoom, camera: before.camera, currentId: 'journal' })
  }
  const step = model.flows[0].steps[1]
  expect([...requireValue(litOf(model, second)).relationshipIds]).toEqual([step.relationshipId])
  const rolesAt = (zoom: Zoom) => {
    const { layout } = shownMap(model, { ...second, zoom })
    const roleOf = rolesOf(litOf(model, second), layout)
    return [step.source, step.target].map(id => roleOf(requireValue(layout.places.get(id))))
  }
  expect(rolesAt('close-up')).toEqual(['step source', 'step target'])
  expect(rolesAt('components')).toEqual(['step source', 'step target'])
  // Both ends stand inside one container, which Containers draws closed.
  expect(rolesAt('containers')).toEqual(['step target', 'step target'])
})

test.concurrent("a flow reference in a task record lights the flow of the task's own project and opens its reader", async () => {
  const base = await withFixture(fixture, loadTerminalModel)
  const flow = base.flows[0]
  const task = (id: string, projectKey?: string): WorkItem => ({
    id,
    title: id,
    status: 'In Progress',
    assignees: [],
    references: [flow.id],
    modifiedFiles: [],
    acceptanceCriteriaCompleted: 0,
    acceptanceCriteriaCount: 0,
    updatedAt: '',
    ...(projectKey === undefined ? {} : { projectKey }),
  })
  // A combined map keys a mounted project's flow as shop::<local id>, so both projects can own the same local ID.
  const model = {
    ...base,
    flows: [...base.flows, { ...flow, id: `shop::${flow.id}` }],
    work: {
      statuses: ['To Do', 'In Progress', 'Done'],
      defaultStatus: 'To Do',
      items: [task('TASK-1'), task('shop:TASK-1', 'shop')],
    },
  }
  const enterReference = (state: ViewerState, item: WorkItem): ViewerState => {
    // The record lists its rows once the reader has delivered the task's details.
    const details = {
      id: item.id,
      description: '',
      acceptanceCriteria: [],
      definitionOfDone: [],
      implementationPlan: '',
      implementationNotes: '',
      comments: [],
    }
    const opened = openWorkTask(model, state, item.id)
    let record: ViewerState = { ...opened, taskRecord: { ...requireValue(opened.taskRecord), details } }
    const row = taskRecordView(viewerTheme(), item, details, detailsContentWidth(record), undefined).links.findIndex(
      link => link !== undefined && 'reference' in link,
    )
    while (requireValue(record.taskRecord).row < row) record = reduceViewer(model, record, 'down')
    return reduceViewer(model, record, 'enter')
  }
  for (const [item, flowId] of [
    [model.work.items[0], flow.id],
    [model.work.items[1], `shop::${flow.id}`],
  ] as const) {
    const opened = enterReference(initialState(model, SCREEN), item)
    expect(opened.work).toBeUndefined()
    expect(opened.flowReading).toBe(true)
    expect(shownFlow(model, opened)?.id).toBe(flowId)
    // A reference opens its flow; it does not toggle off a flow that is already lit.
    expect(shownFlow(model, enterReference(opened, item))?.id).toBe(flowId)
  }
  // A flow has no single element to stand on, so a task naming only a flow places no pin.
  expect(pinsOf(model.work.items, model, 'Done')).toEqual([])
})
