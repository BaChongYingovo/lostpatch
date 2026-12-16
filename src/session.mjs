import { apply, replace, parsePatch, literals, LIMIT } from './replay.mjs'

const str = (s) => typeof s === 'string'
function json(s) {
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}
function timestamp(v) {
  const t = (str(v) || typeof v === 'number') && new Date(v)
  return t && Number.isFinite(+t) ? t.toISOString() : ''
}
// A transcript path is a label. It is never opened as a file or used as an
// output location. Preserve case even when searching Windows history on Linux.
export function label(path, cwd = '') {
  if (!str(path) || !path || path.length > 4096 || /[\0\r\n]/.test(path)) return ''
  const win = /^(?:[a-z]:[\\/]|\\\\)/i
  const clean = (s) => s.replaceAll('\\', '/')
  if (win.test(path) || win.test(cwd)) path = clean(path)
  if (!path.startsWith('/') && !win.test(path) && cwd) {
    path = (win.test(cwd) ? clean(cwd) : cwd).replace(/\/$/, '') + '/' + path
  }
  return path.replace(/(^|\/)\.\/+/g, '$1')
}

function edits(name, a) {
  const path = a?.file_path ?? a?.path
  if (!path || a.dryRun || a.dry_run) return []
  if (name === 'Read' || name === 'read') return [{ op: 'read', path }]
  if (['Write', 'write', 'ops_write_file'].includes(name) && str(a.content))
    return [{ op: 'write', path, body: a.content }]
  if (name === 'Edit' || name === 'edit') {
    if (!str(a.old_string) || !str(a.new_string)) return [{ op: 'gap', path }]
    return [{ op: 'edit', path, edits: [[a.old_string, a.new_string]], all: a.replace_all === true }]
  }
  if (name === 'ops_edit_file' && Array.isArray(a.edits))
    return [{ op: 'edit', path, edits: a.edits.map((e) => [e?.oldText, e?.newText]) }]
  return name === 'MultiEdit' ? [{ op: 'gap', path }] : []
}

function numberedRead(m) {
  const text = m?.content?.[0]?.text
  if (
    m?.isError !== false ||
    !str(text) ||
    text.length > LIMIT * 2 ||
    !text.includes('(End of file - total ')
  )
    return
  const match =
    /^<path>([^\n]+)<\/path>\n<type>file<\/type>\n<content>\n([\s\S]*)\n\n\(End of file - total (\d+) lines?\)\n<\/content>\s*$/.exec(
      text,
    )
  if (!match || +match[3] > 200000) return
  const lines = match[2].split('\n')
  if (lines.length !== +match[3]) return
  for (let n = 0; n < lines.length; n++) {
    const prefix = n + 1 + ': '
    if (!lines[n].startsWith(prefix)) return
    lines[n] = lines[n].slice(prefix.length)
    if (/\.{3}.*(?:truncated|characters omitted)/i.test(lines[n])) return
  }
  return {
    filePath: match[1],
    numLines: lines.length,
    totalLines: lines.length,
    startLine: 1,
    content: lines.join('\n'),
  }
}

function codexResult(payload) {
  const raw = payload.output
  const v = str(raw) ? (json(raw) ?? raw) : raw
  const summary = Array.isArray(v) ? v.map((x) => x?.text).join('\n') : (v?.output ?? raw)
  if (v?.metadata?.exit_code != null) return v.metadata.exit_code === 0 ? 'yes' : 'no'
  if (!str(summary)) return 'unknown'
  const exit = /^Exit code: (-?\d+)\b/.exec(summary)
  if (exit) return Number(exit[1]) === 0 ? 'yes' : 'no'
  if (/^(?:unsupported (?:custom tool|function) call:|approval request failed\b)/im.test(summary)) return 'no'
  if (
    /^(?:Script error:|.*(?:verification failed|failed to apply|apply_patch failed|aborted|rejected|patch failed|error:))/im.test(
      summary,
    )
  )
    return 'no'
  if (/^(?:Success\. Updated the following files:|Done!|Patch applied successfully)/i.test(summary))
    return 'yes'
  return 'unknown'
}

// One instance per log. Never join replacement chains across log boundaries.
export class Session {
  pending = new Map()
  bases = new Map()
  units = 0
  queued = 0
  cwd = ''
  n = 0
  stats = { bad: 0, skipped: 0, failed: 0, unsupported: 0, unmatched: 0 }
  constructor(emit) {
    this.emit = emit
  }

  forget(key) {
    this.units -= this.bases.get(key)?.body.length ?? 0
    this.bases.delete(key)
  }
  record(meta, kind, reason, body) {
    if (!str(body) || body.length > LIMIT) {
      if (kind !== 'fragment') this.forget(meta.key)
      this.stats.skipped++
      return
    }
    const version = { ...meta, kind, reason, body }
    if (kind !== 'fragment' && reason !== 'deleted') {
      this.forget(meta.key)
      while (this.units + body.length > LIMIT * 6 || this.bases.size >= 8000)
        this.forget(this.bases.keys().next().value)
      this.units += body.length
      this.bases.set(meta.key, version)
    }
    this.emit(version)
  }

  change(meta, c, extra) {
    const path = label(c.path, meta.cwd)
    if (!path) {
      this.stats.skipped++
      return
    }
    const key = meta.source + '\0' + path
    const v = { ...meta, key, path }
    if (extra && label(extra.filePath, meta.cwd) !== path) extra = null
    if (c.op === 'read') {
      if (
        extra?.startLine === 1 &&
        Number.isInteger(extra.numLines) &&
        extra.numLines === extra.totalLines &&
        str(extra.content)
      )
        this.record(v, 'snapshot', 'read', extra.content)
      return
    }
    if (str(extra?.originalFile) && this.bases.get(key)?.body !== extra.originalFile)
      this.record(v, 'snapshot', 'before', extra.originalFile)
    const base = this.bases.get(key)
    this.forget(key)
    if (c.op === 'delete' && str(c.body) && !v.proposed) return this.record(v, 'snapshot', 'deleted', c.body)
    if (c.op === 'delete' || c.op === 'gap') return
    if (extra?.userModified || (str(extra?.content) && extra.content !== c.body)) {
      this.stats.skipped++
      return
    }
    if (c.op === 'write') return this.record(v, 'snapshot', 'write', c.body)
    if (c.move) {
      v.path = label(c.move, meta.cwd)
      if (!v.path) return
      v.key = meta.source + '\0' + v.path
      this.forget(v.key)
    }
    if (base?.proposed) v.proposed = true
    const body = !base
      ? null
      : c.op === 'edit'
        ? replace(base.body, c.edits, c.all)
        : apply(base.body, c.body)
    if (body !== null) return this.record(v, 'replay', c.op, body)
    const fragment =
      c.op === 'edit'
        ? JSON.stringify(
            c.edits.map(([before, after]) => ({ before, after })),
            null,
            2,
          )
        : c.body
    if (fragment) this.record(v, 'fragment', base ? 'conflict' : 'missing', fragment)
  }

  take(id) {
    const entry = this.pending.get(id)
    if (entry) {
      this.pending.delete(id)
      this.queued -= entry.weight
    }
    return entry
  }
  queue(id, source, changes, wrapped = false) {
    if (!str(id) || !changes.length) return
    if (this.pending.has(id)) {
      this.gap()
      return
    }
    if (this.pending.size >= 256 || this.queued + this.weight > LIMIT * 6) this.gap()
    const meta = { source, cwd: this.cwd, time: this.time, line: this.n, proposed: false }
    this.pending.set(id, { meta, changes, wrapped, weight: this.weight })
    this.queued += this.weight
  }
  complete(id, source, status, extra) {
    const entry = this.take(id)
    if (!entry || entry.meta.source !== source) return
    if (status === 'no') {
      this.stats.failed++
      return
    }
    entry.meta.proposed = entry.wrapped || status !== 'yes'
    for (const c of entry.changes) this.change(entry.meta, c, c.op === 'read' ? extra?.file : extra)
  }

  // Both Codex history formats can include text even on a failed delete.
  // Read the outcome first. A later tool output describes the same operation.
  fileChange(id, event) {
    if (!str(id) || !id) return
    // Desktop exec and its nested patch use different IDs. A native event
    // supersedes pending guesses for its paths, even when the patch failed.
    if (this.pending.size) {
      const paths = new Set(Object.keys(event.changes ?? {}).map((p) => label(p, this.cwd)))
      for (const entry of this.pending.values()) {
        if (entry.wrapped)
          entry.changes = entry.changes.filter((c) => !paths.has(label(c.path, entry.meta.cwd)))
      }
    }
    const failed = ['failed', 'declined', 'cancelled', 'canceled', 'rejected', 'aborted'].includes(
      event.status,
    )
    if (event.success === false || failed) {
      this.take(id)
      this.stats.failed++
      return
    }
    const confirmed = event.success === true || event.status === 'completed'
    const changes = []
    for (const [path, op] of Object.entries(event.changes ?? {})) {
      if (op?.type === 'add' && str(op.content)) changes.push({ op: 'write', path, body: op.content })
      else if (op?.type === 'update' && str(op.unified_diff))
        changes.push({ op: 'patch', path, body: op.unified_diff, move: op.move_path })
      else if (op?.type === 'delete') changes.push({ op: 'delete', path, body: op.content })
      else changes.push({ op: 'gap', path })
    }
    if (changes.length) {
      this.take(id)
      this.queue(id, 'Codex', changes)
    }
    this.complete(id, 'Codex', confirmed ? 'yes' : 'unknown')
  }

  codex(p) {
    if (!p) return
    const id = p.call_id
    if (p.type === 'patch_apply_end') return this.fileChange(id, p)
    if (p.type === 'item_completed' && p.item?.type === 'FileChange')
      return this.fileChange(p.item.id, p.item)
    if (p.type === 'custom_tool_call_output' || p.type === 'function_call_output') {
      if (this.pending.has(id)) this.complete(id, 'Codex', codexResult(p))
      return
    }
    if (!['custom_tool_call', 'function_call'].includes(p.type)) return
    const wrapper = /^(?:functions\.)?exec$/.test(p.name)
    if (!wrapper && !/^(?:functions\.)?apply_patch$/.test(p.name)) return
    const args = p.input ?? json(p.arguments) ?? p.arguments
    const input = str(args) ? args : (args?.patch ?? args?.input)
    if (!str(input) || !input.includes('*** Begin Patch')) return
    const changes = (wrapper ? literals(input) : [input]).flatMap(parsePatch)
    if (!changes.length) this.stats.unsupported++
    if (p.status !== 'failed') this.queue(id, 'Codex', changes, wrapper)
  }

  line(text) {
    this.n++
    if (!text.trim()) return
    const r = json(text)
    if (!r) {
      this.gap()
      return
    }
    this.weight = text.length
    this.time = timestamp(r.timestamp ?? r.time)
    const cwd = r.cwd ?? (['session_meta', 'turn_context'].includes(r.type) ? r.payload?.cwd : null)
    if (str(cwd)) this.cwd = label(cwd)
    if (r.type === 'session' || r.type === 'session_meta') this.reset()
    if (r.type === 'response_item' || r.type === 'event_msg') return this.codex(r.payload)
    if (r.type === 'tool/call') {
      const d = r.data
      if (d?.name)
        this.queue(d.callId, 'DSH', edits(d.name, str(d.arguments) ? json(d.arguments) : d.arguments))
    }
    if (r.type === 'tool/result') {
      const m = r.data?.message
      const id = m?.toolCallId ?? m?.source?.callId
      if (m && this.pending.has(id)) {
        const extra = this.pending.get(id).changes[0].op === 'read' ? { file: numberedRead(m) } : null
        this.complete(id, 'DSH', m.isError ? 'no' : m.isError === false ? 'yes' : 'unknown', extra)
      }
    }
    if (!Array.isArray(r.message?.content)) return
    for (const b of r.message.content) {
      if (r.type === 'assistant' && b?.type === 'tool_use') this.queue(b.id, 'Claude', edits(b.name, b.input))
      if (r.type === 'user' && b?.type === 'tool_result')
        this.complete(b.tool_use_id, 'Claude', b.is_error ? 'no' : 'yes', r.toolUseResult)
    }
  }

  reset() {
    this.stats.unmatched += this.pending.size
    this.bases.clear()
    this.pending.clear()
    this.units = this.queued = 0
  }
  gap() {
    this.stats.bad++
    this.reset()
  }
  finish() {
    this.reset()
    return this.stats
  }
}
