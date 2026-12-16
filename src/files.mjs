import { homedir } from 'node:os'
import { join } from 'node:path'
import { lstat, readdir, open } from 'node:fs/promises'
import { constants } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import * as zlib from 'node:zlib'
import { scan } from './stream.mjs'

export function roots() {
  const home = homedir()
  const codex = process.env.CODEX_HOME || join(home, '.codex')
  return [
    join(codex, 'sessions'),
    join(codex, 'archived_sessions'),
    join(process.env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'projects'),
    join(home, '.dsh', 'sessions'),
  ]
}

export async function* logs(path, problems, optional = false, depth = 0) {
  let stat
  try {
    stat = await lstat(path)
  } catch (e) {
    if (!(optional && e.code === 'ENOENT')) problems('inaccessible')
    return
  }
  if (stat.isSymbolicLink() || depth > 24) {
    problems('skipped')
    return
  }
  if (stat.isFile()) {
    if (!depth || /\.jsonl(?:\.zstd?)?$/i.test(path)) yield path
    return
  }
  if (!stat.isDirectory()) {
    problems('skipped')
    return
  }
  let names
  try {
    names = await readdir(path, { withFileTypes: true })
  } catch {
    problems('inaccessible')
    return
  }
  for (const e of names.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0))) {
    if (e.isDirectory() || (e.isFile() && /\.jsonl(?:\.zstd?)?$/i.test(e.name)))
      yield* logs(join(path, e.name), problems, false, depth + 1)
  }
}

export async function scanFile(path, emit, config) {
  const file = await open(
    path,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
  )
  try {
    if (!(await file.stat()).isFile()) throw new Error('Expected regular file')
    const input = file.createReadStream({ highWaterMark: 256 * 1024, autoClose: false })
    if (!/\.zstd?$/i.test(path)) return await scan(input, emit, config)
    if (!zlib.createZstdDecompress)
      throw Object.assign(new Error('Zstandard unavailable'), { code: 'NO_ZSTD' })
    const unzip = zlib.createZstdDecompress({
      params: { [zlib.constants.ZSTD_d_windowLogMax]: 27 },
      chunkSize: 128 * 1024,
    })
    return await pipeline(input, unzip, (chunks) => scan(chunks, emit, config))
  } finally {
    await file.close()
  }
}
