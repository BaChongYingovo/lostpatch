import { Session } from './session.mjs'

const MAX_ROW = 16 * 1024 * 1024
const decoder = new TextDecoder('utf-8', { fatal: true })

export async function scan(chunks, emit, { onProgress, signal } = {}) {
  const session = new Session(emit)
  let parts = [],
    size = 0,
    total = 0
  function accept(segment) {
    size += segment.byteLength
    if (size <= MAX_ROW) parts.push(segment)
  }
  function end() {
    let text
    if (size <= MAX_ROW) {
      let row = parts[0]
      if (parts.length > 1) {
        row = new Uint8Array(size)
        let p = 0
        for (const part of parts) {
          row.set(part, p)
          p += part.length
        }
      }
      try {
        text = decoder.decode(row)
      } catch {}
    }
    parts = []
    size = 0
    if (text === undefined) {
      session.n++
      session.gap()
    } else session.line(text)
  }
  for await (const chunk of chunks) {
    signal?.throwIfAborted()
    let start = 0
    for (let i; (i = chunk.indexOf(10, start)) !== -1; ) {
      accept(chunk.subarray(start, i))
      end()
      start = i + 1
    }
    if (start < chunk.length) accept(chunk.subarray(start))
    total += chunk.length
    if (onProgress) await onProgress(total)
  }
  if (size) end()
  return { ...session.finish(), bytes: total, lines: session.n }
}
