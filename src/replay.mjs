// Refuse a reconstruction that needs a guess. An empty file is a valid result.
export const LIMIT = 4 * 1024 * 1024

export function replace(text, edits, all = false) {
  if (!edits.length || edits.length > 100 || (all && edits.length !== 1)) return null
  const spans = []
  let size = text.length
  for (const [old, next] of edits) {
    if (typeof old !== 'string' || !old || typeof next !== 'string') return null
    let at = text.indexOf(old)
    if (at < 0 || (!all && text.indexOf(old, at + 1) >= 0)) return null
    do {
      size += next.length - old.length
      if (size > LIMIT || spans.length >= 50000) return null
      spans.push([at, at + old.length, next])
      at = all ? text.indexOf(old, at + old.length) : -1
    } while (at >= 0)
  }
  spans.sort((a, b) => a[0] - b[0])
  let pos = 0,
    result = ''
  for (const [from, to, next] of spans) {
    if (from < pos) return null
    result += text.slice(pos, from) + next
    pos = to
  }
  return result + text.slice(pos)
}

const header = /^\*\*\* (Add|Update|Delete) File: (.+)$/

export function parsePatch(patch) {
  if (typeof patch !== 'string' || patch.length > LIMIT) return []
  const rows = patch.trim().split(/\r?\n/)
  if (rows.shift() !== '*** Begin Patch' || rows.pop() !== '*** End Patch') return []
  const changes = []
  for (let i = 0; i < rows.length; ) {
    const match = header.exec(rows[i++])
    if (!match || changes.length >= 1024) return []
    const [, kind, path] = match
    let move
    if (kind === 'Update' && rows[i]?.startsWith('*** Move to: ')) move = rows[i++].slice(13)
    const start = i
    while (i < rows.length && !header.test(rows[i])) i++
    const body = rows.slice(start, i)
    if (kind === 'Add') {
      if (body.some((l) => !l.startsWith('+'))) return []
      changes.push({ op: 'write', path, body: body.map((l) => l.slice(1) + '\n').join('') })
    } else if (kind === 'Delete') {
      if (body.length) return []
      changes.push({ op: 'delete', path })
    } else changes.push({ op: 'patch', path, move, body: body.join('\n') })
  }
  return changes
}

// Codex context hunks and conventional unified diffs. Do not match by proximity,
// trim whitespace or search other files if the recorded context is ambiguous.
export function apply(text, patch) {
  if (!patch || patch.length > LIMIT || text.length > LIMIT) return null
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const base = text.replaceAll('\r\n', '\n')
  if (base.includes('\r') || (eol === '\r\n' && base.replaceAll('\n', eol) !== text)) return null
  const rows = patch.replace(/\r?\n$/, '').split(/\r?\n/)
  let start = 0
  if (rows[0]?.startsWith('--- ') && rows[1]?.startsWith('+++ ') && rows[2]?.startsWith('@@')) start = 2
  const hunks = []
  let h
  for (const row of rows.slice(start)) {
    if (row === '@@' || row.startsWith('@@ ') || !h) {
      if (hunks.length >= 128) return null
      h = { old: [], next: [], eof: false }
      hunks.push(h)
      if (row === '@@' || row.startsWith('@@ ')) {
        const count = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(row)
        if (count) h.counts = [Number(count[1] ?? 1), Number(count[2] ?? 1)]
        else if (row.startsWith('@@ ')) h.anchor = row.slice(3)
        continue
      }
    }
    if (h.eof) return null
    if (row === '*** End of File') h.eof = true
    else if (row.startsWith('-')) h.old.push(row.slice(1))
    else if (row.startsWith('+')) h.next.push(row.slice(1))
    else if (row.startsWith(' ') || !row) {
      h.old.push(row.slice(1))
      h.next.push(row.slice(1))
    } else return null
  }
  const src = '\n' + base + (base.endsWith('\n') ? '' : '\n')
  let pos = 0,
    result = ''
  for (const { old, next, eof, counts, anchor } of hunks) {
    if (!old.length || (counts && (old.length !== counts[0] || next.length !== counts[1]))) return null
    const find = '\n' + old.join('\n') + '\n'
    const at = src.indexOf(find)
    if (at < pos || src.indexOf(find, at + 1) !== -1) return null
    if (anchor) {
      const marker = '\n' + anchor + '\n',
        p = src.indexOf(marker)
      if (p < 0 || p >= at || src.indexOf(marker, p + 1) !== -1) return null
    }
    result += src.slice(pos, at) + (next.length ? '\n' + next.join('\n') : '')
    pos = at + find.length - 1
    if (eof && pos !== src.length - 1) return null
  }
  if (!hunks.length) return null
  result = (result + src.slice(pos)).slice(1)
  if (!base.endsWith('\n')) result = result.slice(0, -1)
  result = result.replaceAll('\n', eol)
  return result.length <= LIMIT ? result : null
}

// The desktop client can record a literal patch inside a JavaScript tool call.
// Allow one adjacent const binding. No interpreter, interpolation or data flow.
export function literals(script) {
  if (typeof script !== 'string' || script.length > 2 * LIMIT) return []
  const calls =
    /(?:\btools\.apply_patch\(\s*|^[ \t]*const\s+([a-zA-Z_]\w*)\s*=\s*)(String\.raw)?(["'`])(?=\s*\*{3} Begin Patch)/gm
  const use =
    /^(?:\s*;|[ \t]*\r?\n)\s*(?:const\s+\w+\s*=\s*|text\(\s*)?(?:await\s+)?tools\.apply_patch\(\s*([a-zA-Z_]\w*)\s*\)/
  const out = []
  for (let m; (m = calls.exec(script)); ) {
    const [, name, raw, quote] = m
    if (raw && quote !== '`') continue
    let s = '',
      i = calls.lastIndex
    for (; i < script.length; i++) {
      const ch = script[i]
      if (ch === quote) {
        const tail = script.slice(i + 1)
        if (name ? use.exec(tail)?.[1] === name : /^\s*\)/.test(tail)) out.push(s)
        break
      }
      if (quote === '`' && ch === '$' && script[i + 1] === '{') break
      if (ch !== '\\') {
        s += ch
        continue
      }
      const c = script[++i]
      if (raw) {
        s += '\\' + c
        continue
      }
      if (c === 'u' || c === 'x') {
        const len = c === 'u' ? 4 : 2,
          hex = script.slice(i + 1, i + 1 + len)
        if (hex.length !== len || /[^0-9a-f]/i.test(hex)) break
        s += String.fromCharCode(parseInt(hex, 16))
        i += len
      } else if (c && '\\`"\'/$'.includes(c)) s += c
      else if (c && 'nrtbfv'.includes(c)) s += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v' }[c]
      else break
    }
    calls.lastIndex = i + 1
  }
  return out
}
