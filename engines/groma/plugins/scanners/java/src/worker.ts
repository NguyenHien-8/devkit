import { parentPort, workerData } from 'node:worker_threads'
import { requireValue } from '../../../../src/shared/require-value.ts'
import { scanJavaProjects } from './index.ts'

requireValue(parentPort).postMessage(await scanJavaProjects(workerData.root, workerData.files))
requireValue(parentPort).close()
