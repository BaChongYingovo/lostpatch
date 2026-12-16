export function matches(path, q) {
  const needle = q.replaceAll('\\', '/').replace(/^\.\//, '').toLowerCase()
  const full = path.replaceAll('\\', '/').toLowerCase()
  return full === needle || full.endsWith('/' + needle)
}

// Each run of minus-lines is a separate piece of evidence. Never bridge
// context lines, additions, or patch hunk boundaries. A line terminator
// after the last removed line cannot be inferred from the patch.
export function removedParts(v) {
  if (v?.kind !== 'fragment') return []
  if (v.source !== 'Codex') {
    const edits = JSON.parse(v.body)
    return edits.map((e) => e.before).filter((s) => typeof s === 'string' && s.length)
  }
  const rows = v.body.split(/\r?\n/)
  const header = rows[0]?.startsWith('--- ') && rows[1]?.startsWith('+++ ') && rows[2]?.startsWith('@@')
  const parts = []
  let run = []
  for (let i = header ? 2 : 0; i <= rows.length; i++) {
    if (rows[i]?.startsWith('-')) run.push(rows[i].slice(1))
    else if (run.length) {
      parts.push(run.join('\n'))
      run = []
    }
  }
  return parts
}
export function safe(text) {
  return text.replace(
    /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )
}
export function title(v) {
  if (v.reason === 'backup') return 'Backup v' + v.backupVersion
  return (
    {
      read: 'Full read',
      before: 'Before write',
      deleted: 'Before delete',
      write: 'Full write',
      patch: 'Patch replay',
      edit: 'Edit replay',
      missing: 'No base',
      conflict: 'Conflict',
    }[v.reason] ?? v.kind
  )
}
export function compare(a, b) {
  // Newest first. When one Write carries two states, "before" goes last.
  return (
    b.time.localeCompare(a.time) ||
    b.line - a.line ||
    Number(a.reason === 'before') - Number(b.reason === 'before')
  )
}
