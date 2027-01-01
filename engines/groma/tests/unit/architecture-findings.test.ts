import { test } from 'bun:test'
import assert from 'node:assert/strict'
import {
  compareOperationPartition,
  detectDuplicatedLogic,
} from '../../src/features/validation/architecture-findings.ts'

function operation(name: string, body: string, file = `${name}.ts`) {
  return { id: name, name, file, startLine: 1, endLine: 8, tokens: body.split(' ') }
}

// Binding-normalized scanner output. Local names have already been replaced by slots.
const body =
  'if ! $0 return false $0 .entries call .filter call fn $1 .active .map call fn $2 .amount .reduce call fn $3 + $4 0 return $5 > 100'

test('identical copies retain their owners even when short', () => {
  const short = 'return $0 .filter call fn $1 .active .map call fn $2 .amount'
  const operations = [operation('first', short), operation('second', short)]
  const findings = detectDuplicatedLogic(
    [{ operations }],
    new Map([
      ['first.ts', 'billing'],
      ['second.ts', 'reports'],
    ]),
  )
  assert.equal(findings.length, 1)
  assert.equal(findings[0]?.match, 'exact')
  assert.deepEqual(
    findings[0]?.instances.map(item => item.owner),
    ['billing', 'reports'],
  )
})

test('changed literal and inserted guard still match across files and scanner partitions', () => {
  const observations = [
    {
      operations: [
        operation('base', body),
        operation('adjusted', `if ! enabled return false ${body.replace('100', '120')}`),
        operation('copy', body),
      ],
    },
  ]
  const findings = detectDuplicatedLogic(observations, new Map())
  assert.equal(findings.length, 1)
  assert.equal(findings[0]?.match, 'similar')
  assert.equal(findings[0]?.instances.length, 3)
  assert.deepEqual(compareOperationPartition(observations, 0, 2), [[0, 1, 2]])
})

test('unrelated operations with the same scaffolding are not connected by isolated matches', () => {
  const first =
    'if $0 .active return $0 .token call $1 .user call $2 .authorize call if $3 .expired return $4 .refresh call $3 .expiry call return $3 .token || false'
  const second =
    'if $0 .empty return $0 .row call $1 .table call $2 .insert call if $3 .dirty return $4 .flush call $3 .version call return $3 .row || false'
  const observations = [{ operations: [operation('authorize', first), operation('save', second)] }]
  assert.deepEqual(detectDuplicatedLogic(observations, new Map()), [])
  assert.deepEqual(compareOperationPartition(observations, 0, 1), [])
})

test('a near copy inside its containing operation is not a second implementation', () => {
  const outer = operation('outer', body)
  const inner = { ...operation('inner', body.replace('100', '200'), outer.file), startLine: 2, endLine: 6 }
  assert.deepEqual(detectDuplicatedLogic([{ operations: [outer, inner] }], new Map()), [])
})
