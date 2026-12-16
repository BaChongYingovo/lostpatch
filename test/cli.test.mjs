import test from 'node:test'
import assert from 'node:assert/strict'
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as zlib from 'node:zlib'
import { example } from '../src/demo.mjs'
import { scan } from '../src/stream.mjs'

const bin = fileURLToPath(
  new URL(process.env.LOSTPATCH_BUNDLE ? '../dist/lostpatch.mjs' : '../bin/lostpatch.mjs', import.meta.url),
)

test('a fragment can yield just the deleted text without joining unrelated edits', (t) => {
  const { run, dir } = setup(t)
  const lines = [
    '--- a/page.js',
    '+++ b/page.js',
    '@@ -1,3 +1,2 @@',
    '-first',
    '--dash',
    '+new',
    ' context',
    '@@ -7 +6 @@',
    '-last',
    '+other',
  ]
  const row = {
    type: 'event_msg',
    payload: {
      type: 'patch_apply_end',
      success: true,
      call_id: 'e',
      changes: {
        'page.js': { type: 'update', unified_diff: lines.join('\n') },
      },
    },
  }
  writeFileSync(join(dir, 'sample.jsonl'), JSON.stringify(row))
  const args = ['page.js', '--from', '.']
  const [entry] = JSON.parse(run(...args, '--json').stdout).versions
  assert.equal(entry.removedParts, 2)
  assert.equal(run(...args, '--show', entry.id, '--part', '1').stdout, 'first\n-dash')
  assert.equal(run(...args, '--save', entry.id, '--part', '2', '--out', 'old.txt').status, 0)
  assert.equal(readFileSync(join(dir, 'old.txt'), 'utf8'), 'last')
  assert.equal(run(...args, '--show', entry.id, '--part', '3').status, 2)
  assert.equal(run(...args, '--show', entry.id).stdout, lines.join('\n'))
  assert.equal(run(...args, '--part', '0').status, 2)
  const sample = JSON.parse(run('--demo', '--json').stdout).versions
  const frag = sample.find((v) => v.kind === 'fragment')
  assert.equal(run('--demo', '--show', frag.id, '--part', '1').stdout, 'return 5')
  assert.equal(run('--demo', '--show', sample[0].id, '--part', '1').status, 2)
})
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'lostpatch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const run = (...args) =>
    spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: 'utf8', timeout: 7000 })
  return { dir, run }
}

test('default listing leaks no code, IDs select stable versions, save refuses existing files', (t) => {
  const { dir, run } = setup(t)
  for (const { name, data } of example()) writeFileSync(join(dir, name), data)
  const args = ['cart.ts', '--from', '.']
  const a = run(...args, '--json')
  assert.equal(a.status, 0, a.stderr)
  assert.doesNotMatch(a.stdout, /subtotal|return 0/)
  const { versions } = JSON.parse(a.stdout)
  assert.equal(versions.length, 4)
  assert.equal(versions[0].reason, 'write')
  const id = versions.find((v) => v.kind === 'replay').id
  const b = run(...args, '--show', id)
  assert.equal(b.status, 0, b.stderr)
  assert.match(b.stdout, /return subtotal \+ shipping/)
  const save = run(...args, '--save', id, '--out', 'restored.txt')
  assert.equal(save.status, 0, save.stderr)
  assert.equal(readFileSync(join(dir, 'restored.txt'), 'utf8'), b.stdout)
  const bad = run(...args, '--save', versions[0].id, '--out', 'restored.txt')
  assert.notEqual(bad.status, 0)
  assert.equal(readFileSync(join(dir, 'restored.txt'), 'utf8'), b.stdout)
  assert.equal(run('tax.ts', '--from', '.', '--json').status, 0)
  assert.equal(run('nothing.js', '--from', '.').status, 1)
})

const backupId = '11111111-1111-4111-8111-111111111111'
const backupName = (target, version) =>
  createHash('sha256').update(target).digest('hex').slice(0, 16) + '@v' + version

test('Claude backup search works without a log, uses the original absolute path and exports exact bytes', (t) => {
  const { dir, run } = setup(t)
  const store = join(dir, 'store', backupId)
  mkdirSync(store, { recursive: true })
  const original = join(dir, 'one', 'cart.ts')
  const data = '\ufeffexport const value = 12\r\n草稿🌳'
  writeFileSync(join(store, backupName(original, 3)), data)
  writeFileSync(join(store, backupName(original, 11)), '')
  writeFileSync(join(store, backupName(join(dir, 'two', 'cart.ts'), 3)), 'another folder')
  writeFileSync(join(store, backupName(original, '3.txt')), 'unrelated')
  const args = ['--claude-backups', 'one/cart.ts', '--from', 'store']
  const scan = run(...args, '--json')
  assert.equal(scan.status, 0, scan.stderr)
  assert.doesNotMatch(scan.stdout, /草稿|export const|another folder/)
  const { versions, stats } = JSON.parse(scan.stdout)
  assert.equal(versions.length, 2)
  assert.equal(stats.logs, 0)
  assert.equal(stats.backups, 2)
  const old = versions.find((v) => v.backupVersion === 3)
  assert.equal(old.reason, 'backup')
  assert.equal(run(...args, '--save', old.id, '--out', 'copy.txt').status, 0)
  assert.deepEqual(readFileSync(join(dir, 'copy.txt')), Buffer.from(data))
  assert.equal(run(...args, '--save', old.id, '--out', 'copy.txt').status, 2)
  assert.equal(run('--claude-backups', 'cart.ts', '--from', 'store').status, 1)
  assert.equal(run('--claude-backups', '--demo', 'one/cart.ts').status, 2)
  assert.equal(run('one/cart.ts', '--from', 'store').status, 1)
  assert.deepEqual(readdirSync(dir).sort(), ['copy.txt', 'store'])
})

test('backup mode only reads matching regular UTF-8 files in immediate session folders', (t) => {
  const { dir, run } = setup(t)
  const original = '/work/未提交.ts'
  const store = join(dir, 'file-history', backupId)
  mkdirSync(store, { recursive: true })
  const outside = join(dir, 'unrelated')
  mkdirSync(outside)
  writeFileSync(join(outside, backupName(original, 7)), 'sibling')
  const other = '22222222-2222-4222-8222-222222222222'
  symlinkSync(outside, join(dir, 'file-history', other), process.platform === 'win32' ? 'junction' : 'dir')
  const args = ['--claude-backups', original]
  const query = () =>
    spawnSync(process.execPath, [bin, ...args, '--json'], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_CONFIG_DIR: dir },
    })
  const a = query()
  assert.equal(JSON.parse(a.stdout).total, 0)
  for (const [n, body] of [Buffer.from([255]), 'X\0Y', Buffer.alloc(4194305, 65)].entries())
    writeFileSync(join(store, backupName(original, n + 1)), body)
  writeFileSync(join(store, backupName(original, 4)), 'safe')
  const out = query()
  assert.equal(out.status, 0)
  const result = JSON.parse(out.stdout)
  assert.equal(result.total, 1)
  assert.equal(result.versions[0].backupVersion, 4)
  assert.ok(result.stats.errors >= 3)
  assert.equal(run(...args, '--from', 'unrelated').status, 1)
})

test('an archived Windows path can be looked up on any host', (t) => {
  const { dir, run } = setup(t)
  const store = join(dir, backupId)
  mkdirSync(store)
  writeFileSync(join(store, backupName('C:\\Work\\src\\cart.ts', 1)), 'data')
  const args = ['--claude-backups', 'C:/Work/src/cart.ts', '--from', '.']
  const out = run(...args, '--json')
  assert.equal(out.status, 0, out.stderr)
  const [row] = JSON.parse(out.stdout).versions
  const show = run(...args, '--show', row.id)
  assert.equal(show.stdout, 'data')
  assert.match(show.stderr, /Backup v1/)
  assert.equal(run('--claude-backups', 'C:/work/src/cart.ts', '--from', '.').status, 1)
})

test('hard links count as one backup only when all links are inside matching session folders', (t) => {
  const { dir, run } = setup(t)
  const target = '/src/orbit.ts'
  const name = backupName(target, 3)
  const dirs = [backupId, '22222222-2222-4222-8222-222222222222'].map((d) => join(dir, 'store', d))
  for (const folder of dirs) mkdirSync(folder, { recursive: true })
  const source = join(dirs[0], name)
  writeFileSync(source, 'original')
  linkSync(source, join(dirs[1], name))
  const args = ['--claude-backups', target, '--from', 'store', '--from', './store']
  const list = () => JSON.parse(run(...args, '--json').stdout)
  const a = list()
  assert.equal(a.total, 1)
  assert.equal(a.versions[0].backupLinks, 2)
  assert.equal(run(...args, '--show', a.versions[0].id).stdout, 'original')
  linkSync(source, join(dir, 'outside.txt'))
  const b = list()
  assert.equal(b.total, 0)
  assert.ok(b.stats.errors)
  assert.equal(run(...args, '--show', a.versions[0].id).status, 2)
})
test('demo uses no private logs, changes no files, and labels incomplete edits', (t) => {
  const { dir, run } = setup(t)
  const out = run('--demo', '--json')
  assert.equal(out.status, 0, out.stderr)
  const v = JSON.parse(out.stdout).versions
  assert.equal(v.filter((x) => x.kind === 'fragment').length, 1)
  const deleted = v.find((version) => version.reason === 'deleted')
  assert.equal(deleted.path, '/demo/orbit/src/coupon.ts')
  assert.equal(deleted.proposed, false)
  const restored = run('--demo', 'coupon.ts', '--show', deleted.id)
  assert.match(run('--demo', 'coupon.ts').stdout, /1 candidate\n/)
  assert.match(restored.stderr, /Before delete/)
  assert.equal(restored.stdout, 'export const coupon = (price: number) => Math.max(0, price - 10)\n')
  assert.deepEqual(readdirSync(dir), [])
  assert.equal(run('--demo', '--from', '.').status, 2)
})
test('unknown options, missing input and ambiguous selections fail closed', (t) => {
  const { run } = setup(t)
  for (const args of [
    ['--from', 'no-log', 'x'],
    ['--demo', '--save', '001'],
    ['--demo', '--show', 'z'],
    ['--foo'],
    ['--from', '.'],
  ])
    assert.equal(run(...args).status, 2, args.join(' '))
})
test(
  'Zstandard DSH archives work and truncated archives do not silently pass',
  { skip: !zlib.zstdCompressSync },
  (t) => {
    const { dir, run } = setup(t)
    const data = zlib.zstdCompressSync(example()[2].data)
    writeFileSync(join(dir, 'file.v4.jsonl.zstd'), data)
    const a = run('tax.ts', '--from', '.', '--json')
    assert.equal(a.status, 0, a.stderr)
    assert.equal(JSON.parse(a.stdout).versions[0].source, 'DSH')
    writeFileSync(join(dir, 'file.v4.jsonl.zstd'), data.subarray(0, -10))
    assert.equal(run('tax.ts', '--from', '.').status, 2)
  },
)
test('transcript labels never become filesystem paths or terminal commands', (t) => {
  const { dir, run } = setup(t)
  const rows = [
    {
      type: 'tool/call',
      data: {
        name: 'write',
        callId: 'q',
        arguments: { file_path: '../\x1b[31m/evil.txt', content: '\x1b]0;hello\x07' },
      },
    },
    { type: 'tool/result', data: { message: { isError: false, toolCallId: 'q' } } },
  ]
  writeFileSync(join(dir, 'evil.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n'))
  const a = run('evil.txt', '--from', '.')
  assert.equal(a.status, 0, a.stderr)
  assert.doesNotMatch(a.stdout, /\x1b|hello/)
  assert.deepEqual(readdirSync(dir), ['evil.jsonl'])
})
test('symlinked folders do not expand input scope', (t) => {
  const { dir, run } = setup(t)
  const privateDir = mkdtempSync(join(tmpdir(), 'lostpatch-private-'))
  t.after(() => rmSync(privateDir, { recursive: true, force: true }))
  writeFileSync(join(privateDir, 'private.jsonl'), example()[1].data)
  symlinkSync(privateDir, join(dir, 'link'), process.platform === 'win32' ? 'junction' : 'dir')
  assert.equal(run('cart.ts', '--from', 'link').status, 2)
  assert.equal(run('cart.ts', '--from', '.').status, 1)
})
test('parallel search agrees with single file selection and is deterministic', (t) => {
  const { dir, run } = setup(t)
  for (let n = 0; n < 18; n++) writeFileSync(join(dir, n + '.jsonl'), example()[0].data)
  const first = run('cart.ts', '--from', '.', '--json')
  assert.equal(first.status, 0, first.stderr)
  const batch = JSON.parse(first.stdout)
  assert.equal(batch.total, 36)
  assert.equal(batch.stats.logs, 18)
  assert.equal(run('cart.ts', '--from', '.', '--json').stdout, first.stdout)
  const single = JSON.parse(run('cart.ts', '--from', '3.jsonl', '--json').stdout)
  for (const version of single.versions)
    assert.deepEqual(
      batch.versions.find((v) => v.id === version.id),
      version,
    )
  const id = single.versions[0].id
  assert.match(run('cart.ts', '--from', '.', '--show', id).stdout, /shipping/)
})
test('chunk boundaries preserve Unicode, malformed rows never join chains', async () => {
  const data = example()[0].data
  const s = new TextDecoder().decode(data).replaceAll('cart.ts', '書🪐.ts').replaceAll('\n', '\r\n')
  const bytes = new TextEncoder().encode(s)
  for (const chunk of [1, 2, 7, 31, bytes.length]) {
    const out = [],
      parts = []
    for (let i = 0; i < bytes.length; i += chunk) parts.push(bytes.subarray(i, i + chunk))
    const stats = await scan(parts, (v) => out.push(v))
    assert.equal(stats.bad, 0)
    assert.equal(out.at(-1).path, '/demo/orbit/src/書🪐.ts')
    assert.equal(out.at(-1).kind, 'replay')
  }
})
