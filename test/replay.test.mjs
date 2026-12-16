import test from 'node:test'
import assert from 'node:assert/strict'
import { replace, apply, parsePatch, literals } from '../src/replay.mjs'

test('replacements are literal, atomic against one original, and handle empty text', () => {
  assert.equal(
    replace('a b', [
      ['a', 'b'],
      ['b', '$&'],
    ]),
    'b $&',
  )
  assert.equal(replace('a b', [['a b', '']]), '')
  assert.equal(replace('XX', [['X', 'y']], true), 'yy')
  assert.equal(replace('aaa', [['aa', 'b']]), null)
  assert.equal(
    replace('abcd', [
      ['abc', 'X'],
      ['cd', 'Y'],
    ]),
    null,
  )
  assert.equal(
    replace('abc', [
      ['abc', 'a'],
      ['missing', 'Q'],
    ]),
    null,
  )
  assert.equal(replace('abc', [['', 'a']]), null)
  assert.equal(replace('xx', [['x', 'a']]), null)
})

test('Codex splits multiple files and preserves a leading plus or a blank line', () => {
  const changes = parsePatch(
    '*** Begin Patch\n*** Add File: x\n++hi\n+\n*** Update File: y\n@@\n-a\n+b\n*** Delete File: z\n*** End Patch',
  )
  assert.equal(changes.length, 3)
  assert.equal(changes[0].body, '+hi\n\n')
  assert.equal(changes[1].path, 'y')
  assert.equal(apply('a\n', changes[1].body), 'b\n')
  assert.equal(changes[2].op, 'delete')
  assert.equal(parsePatch('*** Begin Patch\n*** Add File: x\n+cut').length, 0)
  assert.equal(parsePatch('*** Begin Patch\n*** Add File: x\n+hi\nuntrusted\n*** End Patch').length, 0)
})

test('patches require exact unique context and do not partly apply', () => {
  assert.equal(apply('a\r\nb\r\nc\r\n', '@@\n a\n-b\n+d\n c'), 'a\r\nd\r\nc\r\n')
  assert.equal(apply('a\nb\nc', '@@\n-a\n+x\n@@\n-c\n+z'), 'x\nb\nz')
  assert.equal(apply('a\nb\n', '@@\n-a\n+x\n@@\n-c\n+z'), null)
  assert.equal(apply('a\na\n', '@@\n-a\n+x'), null)
  assert.equal(apply('a\nb\n', '@@\n-a\n+x\n*** End of File'), null)
  assert.equal(apply('A\nb\n', '@@\n-a\n+x'), null)
  assert.equal(apply('same\n', '@@\n+only additions'), null)
  assert.equal(apply('a\nb\n', '@@ -1,2 +1,2 @@\n a\n-b\n+B\n'), 'a\nB\n')
})

test('static patch text only, no execution or interpolation', () => {
  const patch = '*** Begin Patch\n*** Add File: x\n+ok\n*** End Patch'
  for (const str of [JSON.stringify(patch), '`' + patch + '`', 'String.raw`' + patch + '`']) {
    assert.deepEqual(literals('text(await tools.apply_patch(' + str + '))'), [patch])
  }
  assert.deepEqual(literals('tools.apply_patch(`' + patch.replace('ok', '${throwBad()}') + '`)'), [])
  assert.deepEqual(literals('tools.apply_patch(`' + patch + '`.replace("ok","wrong"))'), [])
  assert.deepEqual(literals('tools.apply_patch("bad" + ' + JSON.stringify(patch) + ')'), [])
})

test('a directly bound patch literal can be read without running a script', () => {
  const body = '*** Begin Patch\n*** Add File: demo.ts\n+hello\n*** End Patch'
  const quoted = JSON.stringify(body)
  for (const value of [quoted, '`' + body + '`', 'String.raw`' + body + '`']) {
    assert.deepEqual(literals('const patch = ' + value + '; text(await tools.apply_patch(patch))'), [body])
    assert.deepEqual(literals('const p=' + value + '\nconst r = await tools.apply_patch(p); text(r)'), [body])
    for (const bad of [
      'let p=' + value + '; tools.apply_patch(p)',
      'const p=' + value + '; tools.apply_patch(other)',
      'const p=' + value + '.replace("hello","x"); tools.apply_patch(p)',
      'const p=' + value + '; { const p=get(); tools.apply_patch(p) }',
      'const p=' + value + '; someCode(); tools.apply_patch(p)',
      'const p=' + value + '; tools.apply_patch(p + "more")',
    ])
      assert.deepEqual(literals(bad), [])
  }
  assert.deepEqual(
    literals('const p=`' + body.replace('hello', '${injected()}') + '`;tools.apply_patch(p)'),
    [],
  )
})
