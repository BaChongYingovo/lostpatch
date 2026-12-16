import { homedir } from 'node:os'
import { join } from 'node:path'
import { lstat, readdir, open } from 'node:fs/promises'
import { constants } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import * as zlib from 'node:zlib'
import { scan } from './stream.mjs'

const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
export function roots() {
  const home = homedir()
  const codex = process.env.CODEX_HOME || join(home, '.codex')
  return [
    join(codex, 'sessions'),
    join(codex, 'archived_sessions'),
    join(claudeHome(), 'projects'),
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

function openInput(path) {
  return open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
}

// Backup names come exclusively from a directory listing. The original path
// supplied by the caller is hashed, never opened. No transcript is involved.
async function* backupNames(dirs, key, problem) {
  const sessions = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
  const seen = new Set()
  for (const dir of dirs ?? [join(claudeHome(), 'file-history')]) {
    try {
      if (!(await lstat(dir)).isDirectory()) {
        problem()
        continue
      }
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (!entry.isDirectory() || !sessions.test(entry.name)) continue
        const child = join(dir, entry.name)
        try {
          const stat = await lstat(child, { bigint: true })
          if (!stat.isDirectory() || seen.has(identity(stat))) continue
          seen.add(identity(stat))
          for (const item of await readdir(child, { withFileTypes: true })) {
            if (!item.isFile() || !item.name.startsWith(key + '@v')) continue
            const v = item.name.slice(key.length + 2)
            if (/^[1-9]\d{0,8}$/.test(v)) yield [join(child, item.name), Number(v)]
          }
        } catch {
          problem()
        }
      }
    } catch (e) {
      if (dirs || e.code !== 'ENOENT') problem()
    }
  }
}

const identity = (stat) => stat.dev + ':' + stat.ino

export async function* backups(dirs, key, problem) {
  // Multiple Claude sessions can share a checkpoint by hard link. Account
  // for every name before reading. An outside link makes the group ineligible.
  const found = new Map()
  for await (const [path, version] of backupNames(dirs, key, problem)) {
    try {
      const stat = await lstat(path, { bigint: true })
      if (!stat.isFile()) {
        problem()
        continue
      }
      const id = identity(stat)
      const entry = found.get(id) ?? { id, path, version, links: 0 }
      if (entry.version !== version) entry.mixed = true
      if (path < entry.path) entry.path = path
      entry.links++
      found.set(id, entry)
    } catch {
      problem()
    }
  }
  for (const entry of found.values()) {
    if (entry.mixed) problem()
    else yield entry
  }
}

export async function readBackup(entry) {
  const file = await openInput(entry.path)
  try {
    const stat = await file.stat({ bigint: true })
    const max = 4 * 1024 * 1024
    if (
      !stat.isFile() ||
      identity(stat) !== entry.id ||
      stat.nlink !== BigInt(entry.links) ||
      stat.size > max
    )
      throw new Error('Unsupported backup')
    const chunks = []
    for await (const chunk of file.createReadStream({ end: max, autoClose: false })) chunks.push(chunk)
    const bytes = Buffer.concat(chunks)
    const body = bytes.toString('utf8')
    if (bytes.length !== Number(stat.size) || body.includes('\0') || !Buffer.from(body).equals(bytes))
      throw new Error('Expected stable UTF-8 text')
    return { body, time: stat.mtime.toISOString(), backupVersion: entry.version, backupLinks: entry.links }
  } finally {
    await file.close()
  }
}

export async function scanFile(path, emit, config) {
  const file = await openInput(path)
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
