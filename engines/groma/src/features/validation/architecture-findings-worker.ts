import { parentPort, workerData } from 'node:worker_threads'
import { requireValue } from '../../shared/require-value.ts'
import { compareOperationPartition } from './architecture-findings.ts'

requireValue(parentPort).postMessage(
  compareOperationPartition(workerData.observations, workerData.first, workerData.step),
)
requireValue(parentPort).close()
