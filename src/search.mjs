import { Worker, parentPort, workerData, isMainThread } from 'node:worker_threads'
import { availableParallelism, freemem } from 'node:os'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { scanFile } from './files.mjs'
import { matches, removedParts } from './present.mjs'

export { isMainThread }

export const hash = (s, n) => createHash('sha256').update(s).digest('hex').slice(0, n)

export function summary(prefix, v) {
  const { time, line, path, source, kind, reason, proposed, body } = v
  const id = prefix + hash(JSON.stringify([line, path, source, kind, reason, proposed, body]), 8)
  return {
    id,
    time,
    line,
    path,
    source,
    kind,
    reason,
    ...(v.backupVersion ? { backupVersion: v.backupVersion, backupLinks: v.backupLinks } : {}),
    proposed,
    bytes: Buffer.byteLength(body),
    removedParts: removedParts(v).length,
  }
}

async function search(path, q) {
  const prefix = hash(path, 4),
    found = []
  try {
    const stats = await scanFile(path, (v) => {
      if (matches(v.path, q)) found.push(summary(prefix, v))
    })
    return { found, stats }
  } catch (e) {
    return { found, error: e.code === 'NO_ZSTD' ? 'zstd' : 'read' }
  }
}

// Decompression and JSON parsing dominate large archives. Each worker sees one
// independent log at a time. Only matching metadata comes back to the parent.
if (!isMainThread && workerData?.lostpatch) {
  parentPort.on('message', async (path) => parentPort.postMessage(await search(path, workerData.q)))
}

export async function searchMany(paths, q, receive) {
  const concurrency = Math.min(4, availableParallelism() - 1, Math.floor(freemem() / 1024 ** 3))
  if (paths.length < 10 || concurrency < 2) {
    for (const path of paths) receive(await search(path, q))
    return
  }
  const queue = paths.values()
  async function run() {
    const worker = new Worker(new URL(import.meta.url), { workerData: { lostpatch: true, q } })
    try {
      for (const path of queue) {
        const next = once(worker, 'message')
        worker.postMessage(path)
        const [result] = await next
        receive(result)
      }
    } finally {
      await worker.terminate()
    }
  }
  await Promise.all(Array.from({ length: concurrency }, run))
}
