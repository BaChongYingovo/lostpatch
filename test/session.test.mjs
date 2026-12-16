import test from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/session.mjs'

const recover = (...rows) => {
  const found = []
  const session = new Session((v) => found.push(v))
  for (const r of rows) session.line(typeof r === 'string' ? r : JSON.stringify(r))
  session.finish()
  return found
}
const call = (name, args, id = 'w') => ({
  type: 'tool/call',
  time: 1700000000000,
  data: { name, arguments: JSON.stringify(args), callId: id },
})
const done = (isError = false, id = 'w') => ({
  type: 'tool/result',
  data: { message: { isError, toolCallId: id } },
})
const write = (content, file_path = 'a.txt') => call('write', { content, file_path })
const edit = (old_string, new_string, file_path = 'a.txt') =>
  call('edit', { file_path, old_string, new_string })
const item = (payload) => ({ type: 'response_item', payload })
const patch = (body, id = 'c') =>
  item({
    type: 'custom_tool_call',
    name: 'apply_patch',
    call_id: id,
    input: '*** Begin Patch\n' + body + '\n*** End Patch',
  })
const result = (output = 'Success. Updated the following files:\nA a.txt', id = 'c') =>
  item({ type: 'custom_tool_call_output', call_id: id, output })
const tool = (name, input) => ({
  type: 'assistant',
  message: { content: [{ type: 'tool_use', id: 'x', name, input }] },
})
const reply = (toolUseResult, err = false) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: 'x', is_error: err }] },
  toolUseResult,
})

test('a failed or unfinished write never becomes a confirmed version', () => {
  const found = recover(write('first'), done(), write('rejected'), done(true), write('lost'))
  assert.deepEqual(
    found.map((x) => x.body),
    ['first'],
  )
  assert.equal(found[0].time, '2023-11-14T22:13:20.000Z')
})
test('same basename in two folders stays separate, including relative paths', () => {
  const found = recover(
    { type: 'session', cwd: 'D:\\lab' },
    write('X', 'one/a.txt'),
    done(),
    edit('X', 'BAD', 'two/a.txt'),
    done(),
    edit('X', 'good', 'D:\\lab\\one\\a.txt'),
    done(),
  )
  assert.deepEqual(
    found.map((x) => x.kind),
    ['snapshot', 'fragment', 'replay'],
  )
  assert.equal(found.at(-1).body, 'good')
  assert.equal(found.at(-1).path, 'D:/lab/one/a.txt')
})
test('a gap, ambiguous edit or corrupt line breaks the chain until a new snapshot', () => {
  const found = recover(
    write('XX'),
    done(),
    edit('X', 'Y'),
    done(),
    edit('XX', 'bad'),
    done(),
    write('one'),
    done(),
    '{bad',
    edit('one', 'no'),
    done(),
    write('two'),
    done(),
    edit('two', 'ok'),
    done(),
  )
  assert.deepEqual(
    found.map((x) => x.kind),
    ['snapshot', 'fragment', 'fragment', 'snapshot', 'fragment', 'snapshot', 'replay'],
  )
  assert.equal(found.at(-1).body, 'ok')
})
test('DSH OPS atomic edits respect the original offsets and skip dry runs', () => {
  const path = 'a.txt'
  const found = recover(
    call('ops_write_file', { path, content: 'xy' }),
    done(),
    call('ops_edit_file', {
      path,
      edits: [
        { oldText: 'x', newText: 'y' },
        { oldText: 'y', newText: 'z' },
      ],
    }),
    done(),
    call('ops_write_file', { path, content: 'ignored', dryRun: true }),
    done(),
  )
  assert.deepEqual(
    found.map((v) => v.body),
    ['xy', 'yz'],
  )
})
test('Claude originalFile gives the actual before-image even after a full overwrite', () => {
  const filePath = '/p/a.txt'
  const found = recover(
    tool('Write', { file_path: filePath, content: 'oops' }),
    reply({ filePath, originalFile: 'old text', content: 'oops' }),
    tool('Edit', { file_path: filePath, old_string: 'oops', new_string: 'good' }),
    reply({ filePath, originalFile: 'oops' }),
    tool('Write', { file_path: filePath, content: 'fail' }),
    reply({}, true),
  )
  assert.deepEqual(
    found.map((v) => v.body),
    ['old text', 'oops', 'good'],
  )
  assert.equal(found[0].reason, 'before')
})
test('Claude partial reads are not file snapshots', () => {
  const read = tool('Read', { file_path: '/p/a' })
  const file = { filePath: '/p/a', startLine: 1, numLines: 1, totalLines: 2, content: 'one' }
  assert.equal(recover(read, reply({ file })).length, 0)
  assert.equal(recover(read, reply({ file: { ...file, totalLines: 1 } }))[0].body, 'one')
})

test('DSH complete numbered reads supersede stale replays, partial or forged ones do not', () => {
  const r = call('read', { file_path: 'a.txt' })
  const response = (path = 'a.txt', lines = '1: first\n2: last', end = 'End of file - total 2 lines') => ({
    type: 'tool/result',
    data: {
      message: {
        isError: false,
        toolCallId: 'w',
        content: [
          {
            type: 'text',
            text:
              '<path>' +
              path +
              '</path>\n<type>file</type>\n<content>\n' +
              lines +
              '\n\n(' +
              end +
              ')\n</content>',
          },
        ],
      },
    },
  })
  const found = recover(write('stale'), done(), r, response(), edit('last', 'new'), done())
  assert.deepEqual(
    found.map((v) => v.body),
    ['stale', 'first\nlast', 'first\nnew'],
  )
  for (const invalid of [
    response('other.txt'),
    response('a.txt', '1: foo\n3: bar'),
    response('a.txt', '2: x'),
    response('a.txt', '1: a', 'Showing lines 1-1 of 3.'),
  ])
    assert.equal(recover(r, invalid).length, 0)
})
test('a result from a partial read or missing match cannot extend a broken chain', () => {
  const a = call('ops_edit_file', { path: 'a.txt', edits: [{ oldText: 'a', newText: 'new' }] })
  const v = recover(write('a'), done(), a, done(true), edit('a', 'b'), done())
  assert.deepEqual(
    v.map((x) => x.body),
    ['a', 'b'],
  )
})
test('disallowed input sizes and a malformed source are handled as missing evidence', () => {
  assert.doesNotThrow(() =>
    recover('null', '{}', JSON.stringify({ type: 'user', message: { content: [null] } })),
  )
  assert.equal(
    recover(write('a'), done(), write('x'.repeat(4194305)), done(), edit('a', 'b'), done()).at(-1).kind,
    'fragment',
  )
})
test('Codex direct calls only use the matching result and handle moves', () => {
  const found = recover(
    { type: 'session_meta', payload: { cwd: '/app' } },
    patch('*** Add File: a.txt\n+old'),
    result('success', 'unrelated'),
    result(),
    patch('*** Update File: a.txt\n*** Move to: b.txt\n@@\n-old\n+modern'),
    result('Done!'),
    patch('*** Add File: b.txt\n+not saved'),
    result('Failed to apply patch'),
  )
  assert.deepEqual(
    found.map((v) => [v.path, v.body]),
    [
      ['/app/a.txt', 'old\n'],
      ['/app/b.txt', 'modern\n'],
    ],
  )
})
test('Codex event and response describing the same change yield one record', () => {
  const found = recover(
    patch('*** Add File: a.txt\n+old'),
    {
      type: 'event_msg',
      payload: {
        type: 'patch_apply_end',
        call_id: 'c',
        success: true,
        changes: { 'a.txt': { type: 'add', content: 'old\n' } },
      },
    },
    result(),
  )
  assert.deepEqual(
    found.map((v) => v.body),
    ['old\n'],
  )
})
test('JS-wrapped Codex calls are marked unconfirmed and never executed', () => {
  const input =
    'throw new Error("no"); tools.apply_patch(`*** Begin Patch\n*** Add File: a\n+ok\n*** End Patch`)'
  const c = item({ type: 'custom_tool_call', name: 'exec', call_id: 'd', input })
  const found = recover(
    c,
    result(
      [
        { type: 'text', text: 'Script completed\nOutput:\n' },
        { type: 'text', text: '{}' },
      ],
      'd',
    ),
  )
  assert.equal(found[0].body, 'ok\n')
  assert.equal(found[0].proposed, true)
  assert.equal(recover(c, result('Script error: failed', 'd')).length, 0)
})
