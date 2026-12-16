import test from 'node:test'
import assert from 'node:assert/strict'
import { replace, apply, literals, parsePatch } from '../src/replay.mjs'
import { Session } from '../src/session.mjs'
import { difference, split } from '../web/diff.mjs'
import { removedParts } from '../src/present.mjs'

function generator(seed) {
  return (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 2 ** 32) * n)
  }
}

const alphabet = ['中', '🪐', '0', 'a', '\t', ' ', '+', '-', '$&', '\\', '`', '@', '<', 'é', 'я']
test('1,000 atomic edit / patch / comparison round trips (seed 41)', () => {
  const rand = generator(41)
  const word = () => Array.from({ length: 1 + rand(18) }, () => alphabet[rand(alphabet.length)]).join('')
  for (let i = 0; i < 1000; i++) {
    const lines = Array.from({ length: 2 + rand(8) }, (_, k) => k + ' ' + word())
    const at = rand(lines.length),
      next = word(),
      src = lines.join('\n') + '\n'
    const target = lines.map((line, k) => (k === at ? next : line)).join('\n') + '\n'
    assert.equal(replace(src, [[lines[at], next]]), target)
    assert.equal(replace(src + src, [[lines[at], next]]), null)
    const patch = '@@\n-' + lines[at] + '\n+' + next
    assert.equal(apply(src, patch), target)
    assert.equal(apply(src + src, patch), null)
    const add =
      '*** Begin Patch\n*** Add File: example\n' + lines.map((s) => '+' + s).join('\n') + '\n*** End Patch'
    const literal = literals('await tools.apply_patch(' + JSON.stringify(add) + ')')
    assert.equal(parsePatch(literal[0])[0].body, src)
    const d = difference(src, target)
    assert.deepEqual(
      d.filter((r) => r[0] !== 'add').map((r) => r[2]),
      split(src),
    )
    assert.deepEqual(
      d.filter((r) => r[0] !== 'del').map((r) => r[2]),
      split(target),
    )
  }
})

test('state model of 4,000 edits, writes, rejections and gaps across 12 directories', () => {
  const rand = generator(148),
    model = new Map(),
    found = []
  const reader = new Session((v) => found.push(v))
  for (let n = 0; n < 4000; n++) {
    const file_path = '/work/' + rand(12) + '/index.ts',
      before = model.get(file_path)
    const id = 's' + n,
      ok = rand(4) > 0,
      w = rand(4) === 0,
      after = 'unique-' + n
    const old = rand(4) === 1 ? 'never matched' : (before ?? 'missing')
    const args = w ? { file_path, content: after } : { file_path, old_string: old, new_string: after }
    reader.line(
      JSON.stringify({
        type: 'tool/call',
        data: { name: w ? 'write' : 'edit', callId: id, arguments: args },
      }),
    )
    assert.equal(found.length, 0)
    reader.line(JSON.stringify({ type: 'tool/result', data: { message: { toolCallId: id, isError: !ok } } }))
    if (!ok) {
      assert.equal(found.length, 0)
      continue
    }
    assert.equal(found.length, 1)
    const v = found.pop()
    assert.equal(v.path, file_path)
    if (w || old === before) {
      assert.equal(v.body, after)
      model.set(file_path, after)
    } else {
      assert.equal(v.kind, 'fragment')
      model.delete(file_path)
    }
  }
})

test('an anchor prevents a unique match in the wrong function', () => {
  const text = 'def other():\n  return 0\n'
  assert.equal(apply(text, '@@ def target():\n-  return 0\n+  return 1'), null)
  assert.equal(apply(text, '@@ def other():\n-  return 0\n+  return 1'), 'def other():\n  return 1\n')
})

test('1,000 Codex deletes preserve recorded text only on success and end the live chain', () => {
  const rand = generator(54)
  for (let n = 0; n < 1000; n++) {
    const out = []
    const session = new Session((v) => out.push(v))
    const emit = (payload) => session.line(JSON.stringify({ type: 'event_msg', payload }))
    const change = (op, id, ok = true) => {
      const changes = { '/a.txt': op }
      emit(
        rand(2)
          ? { type: 'patch_apply_end', call_id: id, success: ok, changes }
          : {
              type: 'item_completed',
              item: {
                type: 'FileChange',
                id,
                changes,
                status: ok ? 'completed' : rand(2) ? 'failed' : 'declined',
              },
            },
      )
    }
    const ok = rand(2) === 1
    const content = Array.from({ length: rand(25) }, () => alphabet[rand(alphabet.length)]).join('')
    const recorded = rand(2) === 1
    change({ type: 'add', content: 'start\n' }, 'a')
    change({ type: 'delete', content: recorded ? content : undefined }, 'b', ok)
    change({ type: 'update', unified_diff: '@@ -1 +1 @@\n-start\n+end\n' }, 'c')
    assert.deepEqual(
      out.filter((v) => v.reason === 'deleted').map((v) => v.body),
      ok && recorded ? [content] : [],
    )
    assert.equal(out.at(-1).kind, ok ? 'fragment' : 'replay')
    if (!ok) assert.equal(out.at(-1).body, 'end\n')
  }
})

test('two live calls sharing an ID cannot borrow each other’s result', () => {
  const out = [],
    session = new Session((v) => out.push(v))
  const write = (content) => ({
    type: 'tool/call',
    data: { name: 'write', callId: 'same', arguments: { file_path: 'x', content } },
  })
  const finish = (isError) => ({ type: 'tool/result', data: { message: { isError, toolCallId: 'same' } } })
  for (const row of [write('A'), write('B'), finish(false), finish(true)]) session.line(JSON.stringify(row))
  assert.equal(out.length, 0)
})

test('1,000 nested desktop edits give the same versions as their recorded outcomes alone', () => {
  const rand = generator(101)
  const a = [],
    b = []
  const outer = new Session((v) => a.push(v))
  const plain = new Session((v) => b.push(v))
  const both = (row) => {
    const s = JSON.stringify(row)
    outer.line(s)
    plain.line(s)
  }
  both({ type: 'session_meta', payload: { cwd: '/work' } })
  const bases = new Map()
  for (let i = 0; i < 1000; i++) {
    const name = rand(7) + '/same.txt',
      key = '/work/' + name
    const old = bases.get(key),
      next = 'value' + i
    const failed = rand(4) === 0
    const edit = old && rand(5) > 0
    const change = edit
      ? '*** Update File: ' + name + '\n@@\n-' + old + '\n+' + next
      : '*** Add File: ' + name + '\n+' + next
    const script =
      'tools.apply_patch(' + JSON.stringify('*** Begin Patch\n' + change + '\n*** End Patch') + ')'
    const op = edit
      ? { type: 'update', unified_diff: '@@ -1 +1 @@\n-' + old + '\n+' + next + '\n' }
      : { type: 'add', content: next + '\n' }
    const id = 'call-' + i
    outer.line(
      JSON.stringify({
        type: 'response_item',
        payload: { type: 'custom_tool_call', name: 'exec', call_id: id, input: script },
      }),
    )
    both({
      type: 'event_msg',
      payload: {
        type: 'item_completed',
        item: {
          type: 'FileChange',
          id: 'exec-' + i,
          status: failed ? 'failed' : 'completed',
          changes: { [key]: op },
        },
      },
    })
    outer.line(
      JSON.stringify({
        type: 'response_item',
        payload: { type: 'custom_tool_call_output', call_id: id, output: 'Script completed' },
      }),
    )
    if (!failed) bases.set(key, next)
    assert.equal(a.length, b.length)
    if (a.length) assert.equal(a.at(-1).body, b.at(-1).body)
  }
  const states = (items) => items.map(({ path, kind, body, proposed }) => [path, kind, body, proposed])
  assert.deepEqual(states(a), states(b))
})
test('duplicate lines in a diff still reconstruct both inputs', () => {
  const rand = generator(17)
  const seq = () => Array.from({ length: rand(22) }, () => String(rand(4))).join('\n')
  for (let i = 0; i < 500; i++) {
    const a = seq(),
      b = seq(),
      d = difference(a, b)
    assert.deepEqual(
      d.filter((r) => r[0] !== 'add').map((r) => r[2]),
      split(a),
    )
    assert.deepEqual(
      d.filter((r) => r[0] !== 'del').map((r) => r[2]),
      split(b),
    )
  }
})

test('deleted spans keep literal prefixes and never bridge unchanged lines (seed 57)', () => {
  const rand = generator(57)
  for (let i = 0; i < 1000; i++) {
    const expected = Array.from({ length: 1 + rand(5) }, () =>
      Array.from(
        { length: 1 + rand(4) },
        () => alphabet[rand(alphabet.length)] + alphabet[rand(alphabet.length)],
      ).join('\n'),
    )
    const separator = ['\n@@\n', '\n unchanged\n', '\n+replacement\n'][rand(3)]
    const body = '@@\n' + expected.map((text) => '-' + text.replaceAll('\n', '\n-')).join(separator)
    assert.deepEqual(removedParts({ source: 'Codex', kind: 'fragment', body }), expected)
    const edit = JSON.stringify(expected.map((before) => ({ before, after: 'else' })))
    assert.deepEqual(removedParts({ source: 'DSH', kind: 'fragment', body: edit }), expected)
    assert.deepEqual(removedParts({ source: 'Claude', kind: 'snapshot', body: edit }), [])
  }
})
