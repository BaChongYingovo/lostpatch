#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { hash, summary, searchMany, isMainThread } from '../src/search.mjs'
import { resolve, posix, win32 } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { example } from '../src/demo.mjs'
import { scan } from '../src/stream.mjs'
import { roots, logs, scanFile, backups, readBackup } from '../src/files.mjs'
import { safe, matches, title, compare, removedParts } from '../src/present.mjs'

const help = `LostPatch · Find older versions in local coding agent logs

  lostpatch --demo
  lostpatch cart.ts                        Search local logs by filename
  lostpatch src/cart.ts --from ./logs      Search one file or folder
  lostpatch src/cart.ts --claude-backups   Check Claude backups by original path
  lostpatch cart.ts --show ID              Preview a candidate
  lostpatch cart.ts --show ID --part 1     First removed span from a fragment
  lostpatch cart.ts --save ID --out old.txt

Repeat --from for multiple paths. Keep the same search flags for preview/save.
--claude-backups checks only file-history folders, without reading transcripts.
Give the exact original path. Relative paths start at the current directory.
--json lists metadata only. --limit N changes how many rows are printed.
--demo uses synthetic data only. Use -- before a name beginning with "-".

No network, no setup before the incident. Export creates a NEW file only.
Fragments are edits without a reliable base. A ? flags an unconfirmed call.
Review every candidate. Session logs can be incomplete or contain secrets.`

function fail(msg) {
  console.error('LostPatch · ' + msg)
  return 2
}

async function main() {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      demo: { type: 'boolean' },
      'claude-backups': { type: 'boolean' },
      from: { type: 'string', multiple: true },
      show: { type: 'string' },
      save: { type: 'string' },
      part: { type: 'string' },
      out: { type: 'string' },
      limit: { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (o.help || process.argv.length === 2) {
    console.log(help)
    return 0
  }
  const backupMode = o['claude-backups'],
    q = positionals[0],
    select = o.save ?? o.show
  if (backupMode && o.demo) return fail('Use --claude-backups separately from --demo.')
  if (positionals.length > 1 || (!o.demo && !q) || q === '') return fail('Give one filename, or try --demo.')
  if (o.from && (o.demo || o.from.includes(''))) return fail('Choose --demo or a non-empty --from path.')
  if ((o.show != null && o.save != null) || (select != null && (o.json || !/^[a-f0-9]{12}$/.test(select))))
    return fail('Choose a single 12-character ID from the listing. --json is for lists only.')
  if ((o.save != null) != (o.out != null) || o.out === '') return fail('Use --save ID --out NEW_FILE.')
  if (o.part != null && (!select || !/^[1-9]\d*$/.test(o.part)))
    return fail('Use --part N with --show or --save. Numbering starts at 1.')
  const limit = Number(o.limit ?? (o.json ? 10000 : 30))
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000) return fail('Use --limit 1 to 10000.')

  const versions = [],
    stats = { logs: 0, errors: 0, damaged: 0, failed: 0, skipped: 0, unmatched: 0, unsupported: 0 }
  const visited = new Set()
  let selected,
    prefix,
    last = 0,
    ambiguous = false,
    zstd = false
  function accept(v) {
    if (q && !backupMode && !matches(v.path, q)) return
    const meta = summary(prefix, v)
    if (meta.id === select) {
      if (selected) ambiguous = true
      selected = { ...meta, body: v.body }
    }
    if (!select) versions.push(meta)
  }
  function receive({ found, stats: result, error }) {
    if (found) for (const v of found) versions.push(v)
    if (error) {
      if (error === 'zstd') zstd = true
      stats.errors++
      return
    }
    stats.logs++
    stats.damaged += result.bad
    for (const k of ['failed', 'skipped', 'unsupported', 'unmatched']) stats[k] += result[k]
    if (!o.json && process.stderr.isTTY && !select && Date.now() - last > 800) {
      process.stderr.write(
        '\rScanning locally · ' + stats.logs + ' logs · ' + versions.length + ' candidates   ',
      )
      last = Date.now()
    }
  }
  if (o.demo) {
    for (const log of example()) {
      prefix = hash(log.name, 4)
      receive({ stats: await scan([log.data], accept) })
    }
  } else if (backupMode) {
    const path = /^(?:[a-z]:[\\/]|\\\\)/i.test(q)
      ? win32.normalize(q)
      : q.startsWith('/')
        ? posix.normalize(q)
        : resolve(q)
    stats.backups = 0
    const dirs = o.from?.map((dir) => resolve(dir))
    for await (const entry of backups(dirs, hash(path, 16), () => stats.errors++)) {
      prefix = hash(entry.path, 4)
      if (select && !select.startsWith(prefix)) continue
      try {
        const data = await readBackup(entry)
        accept({
          ...data,
          path,
          source: 'Claude',
          kind: 'snapshot',
          reason: 'backup',
          proposed: false,
          line: 0,
        })
        stats.backups++
      } catch {
        stats.errors++
      }
    }
    if (!o.json)
      console.error('Backup matched by path hash only. Times are file modification times. Verify the text.')
  } else {
    for (const dir of o.from ?? roots())
      for await (const path of logs(dir, () => stats.errors++, !o.from)) visited.add(resolve(path))
    if (!select) await searchMany([...visited], q, receive)
    else
      for (const path of visited) {
        prefix = hash(path, 4)
        if (!select.startsWith(prefix)) continue
        try {
          receive({ stats: await scanFile(path, accept) })
        } catch (e) {
          receive({ error: e.code === 'NO_ZSTD' ? 'zstd' : 'read' })
        }
      }
  }
  if (last) process.stderr.write('\r\x1b[K')
  if (zstd) console.error('DSH compressed logs need Node 22.15+, 23.8+ or 24+.')
  if (stats.errors || stats.damaged)
    console.error(
      'Partial scan · ' +
        stats.errors +
        ' unreadable inputs · ' +
        stats.damaged +
        ' damaged or oversized rows.',
    )
  if (select) {
    if (!selected || ambiguous) return fail('Version not uniquely available. List the original logs again.')
    const { kind, proposed } = selected
    const body = o.part ? removedParts(selected)[Number(o.part) - 1] : selected.body
    if (body == null) return fail('No such removed span in this version.')
    console.error(
      title(selected) + (proposed ? ' · unconfirmed' : '') + (kind === 'fragment' ? ' · fragment only' : ''),
    )
    if (o.show) process.stdout.write(process.stdout.isTTY ? safe(body.replaceAll('\r\n', '\n')) : body)
    else {
      if (process.platform === 'win32' && /:/.test(o.out.replace(/^[A-Za-z]:[\\/]/, '')))
        return fail('Use a new regular file.')
      try {
        await writeFile(o.out, body, { flag: 'wx', mode: 0o600 })
      } catch (e) {
        return fail(
          e.code === 'EEXIST'
            ? 'Output already exists. Choose a new file.'
            : 'Cannot save this file. Check path and space.',
        )
      }
      console.log('Saved a new copy · ' + Buffer.byteLength(body) + ' bytes. Review before using it.')
    }
    return 0
  }
  const list = versions.sort((a, b) => compare(a, b) || a.id.localeCompare(b.id)).slice(0, limit)
  if (o.json) console.log(JSON.stringify({ versions: list, total: versions.length, stats }))
  else {
    const count = (n, label) => n + ' ' + label + (n === 1 ? '' : 's')
    console.log(
      (o.demo ? 'LostPatch demo' : 'LostPatch') +
        ' · ' +
        (backupMode ? count(stats.backups, 'backup') : count(stats.logs, 'log')) +
        ' · ' +
        count(versions.length, 'candidate'),
    )
    for (const v of list) {
      const stamp = v.time ? v.time.slice(0, 16).replace('T', ' ') + 'Z' : 'time unknown     '
      console.log(
        v.id,
        stamp,
        v.source.padEnd(6),
        (v.kind + (v.proposed ? '?' : '')).padEnd(10),
        title(v).padEnd(12),
        safe(v.path),
        ...(v.removedParts ? ['· ' + v.removedParts + ' removed span(s)'] : []),
      )
    }
    if (versions.length > list.length)
      console.log('More results available. Increase --limit or narrow --from.')
    if (list.some((v) => v.proposed))
      console.log('? = unconfirmed. A transcript can contain proposed changes that never ran.')
    if (list.some((v) => v.kind === 'fragment'))
      console.log('Fragment = partial change only. Add --part N to --show or --save for one removed span.')
    if (list.length) {
      const pick = o.demo ? (list.find((v) => v.reason === 'before') ?? list[0]) : list[0]
      console.log(
        'Preview with ' + (o.demo ? 'lostpatch --demo' : 'the same search plus') + ' --show ' + pick.id,
      )
    } else
      console.log(
        backupMode
          ? 'No backup matched. Check the original absolute path, including case, and the file-history folder.'
          : 'No match. Try just the filename, or --from PATH to select other logs.',
      )
  }
  if (!versions.length && stats.errors) return 2
  return versions.length ? 0 : 1
}

if (isMainThread)
  process.exitCode = await main().catch((e) =>
    fail(
      e.code?.startsWith('ERR_PARSE_ARGS')
        ? 'Check options with --help.'
        : 'Cannot finish this search. Check the input logs.',
    ),
  )
