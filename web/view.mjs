import { example } from '../src/demo.mjs'
import { scan } from '../src/stream.mjs'
import { compare, safe, title, removedParts, matches } from '../src/present.mjs'
import { difference, split } from './diff.mjs'

const words = {
  local: ['Local only', '仅在本机处理'],
  open: ['Open logs', '打开日志'],
  searchFolder: ['Search a folder', '搜索文件夹'],
  chooseFolder: ['Choose a session folder', '选择会话文件夹'],
  fileLabel: ['Filename or path, e.g. src/invoice.ts', '文件名或路径，例如 src/invoice.ts'],
  folderPrivacy: [
    'Choose only the session folder you want to search. Your browser will share its files with this tab. LostPatch reads JSONL logs locally and keeps only matches in the results.',
    '请只选择要查的会话文件夹。浏览器会让本页访问所选目录下的文件，LostPatch 在本机读取 JSONL 日志，只在结果中保留匹配项。',
  ],
  folder: ['Folder search', '文件夹搜索'],
  another: ['Search for another file', '重新搜索'],
  noLogs: [
    'No .jsonl, .jsonl.zst or .jsonl.zstd logs in the selected folder.',
    '所选目录里没有 .jsonl、.jsonl.zst 或 .jsonl.zstd 日志。',
  ],
  noFolderMatch: [
    'No matching version in the scanned logs. Try the filename alone or another session folder.',
    '在已扫描的日志中没找到匹配版本。可以只填文件名，或试试另一个会话目录。',
  ],
  demoFilter: ['Filter demo…', '筛选示例文件…'],
  noExample: [
    'No match in the example. Your local files have not been searched.',
    '示例里没有这个文件。还没有搜索你的本机日志。',
  ],
  cancel: ['Cancel', '取消搜索'],
  guide: ['Where are my logs?', '去哪找日志？'],
  heading: ['Find the code your agent overwrote.', '找回被 AI 覆盖的那版代码。'],
  lead: [
    'Search Codex, Claude Code and DSH logs by filename, even without a commit. Drop session files here or try the example below.',
    '没有提交过也能试。按文件名搜索 Codex、Claude Code 或 DSH 会话，或把日志拖到这里。',
  ],
  demo: ['Example', '示例'],
  live: ['Your logs', '本地日志'],
  clear: ['Clear logs', '清空列表'],
  history: ['Version history', '历史版本'],
  save: ['Save a copy', '下载副本'],
  savePiece: ['Save fragment', '下载片段'],
  removed: ['Removed text', '被删原文'],
  raw: ['Raw change', '原始改动'],
  plain: ['File', '原文'],
  diff: ['Changes', '对比'],
  copy: ['Copy text', '复制文本'],
  copied: ['Copied', '已复制'],
  noCopy: [
    'Clipboard unavailable. Select the text or save a copy.',
    '无法使用剪贴板，请选中文本或下载副本。',
  ],
  foot: [
    'Files stay in this tab. Nothing is uploaded. Review the saved text before using it.',
    '仅在本页读取，不上传。请核对下载的文本，再决定如何使用。',
  ],
  guide1: [
    'Start in the session folder. On macOS press ⌘⇧G in the picker, or Ctrl+L on Linux, then paste one path below.',
    '在文件选择框里，Mac 按 ⌘⇧G，Linux 按 Ctrl+L，粘贴下面的一条路径。',
  ],
  windows: [
    'Copy a path below. In the picker, press Ctrl+L, paste the path and press Enter.',
    '复制下面的一条路径。在选择框里按 Ctrl+L，将路径粘贴到地址栏并回车。',
  ],
  guide2: [
    'Choose one or more .jsonl or .jsonl.zstd files. Codex also has ~/.codex/archived_sessions/. For large archives use the Node 24 command line version.',
    '选择一份或多份 .jsonl 或 .jsonl.zstd 文件。Codex 也可能存在 ~/.codex/archived_sessions/。大量日志请用 Node 24 命令行版。',
  ],
  guide3: [
    'Every selection replaces this view. Only recorded text can be recovered. Shell commands, missing logs and partial edits may leave no complete copy. Keep logs private.',
    '每次打开会重新载入。只能找回有记录的文本，命令行操作、日志已丢或只有局部编辑时可能没有整稿。请勿公开私人会话。',
  ],
  guide4: [
    'Changes compares the selected text against the newest complete candidate in these logs. It ignores line endings. Saving downloads the selected version as a new .txt file.',
    '对比模式以日志中最新的整稿候选为基准，忽略换行格式。下载只会另存所选内容的 .txt 副本。',
  ],
  drop: ['Drop session logs here', '松开以读取会话日志'],
  filter: ['Find a file…', '搜索文件名…'],
  choose: ['Select a file', '选择文件'],
  loading: ['Reading locally…', '正在本机读取…'],
  checking: ['Looking for recorded versions…', '正在查找历史版本…'],
  none: [
    'No match. Try a different filename or open other session logs.',
    '没有找到。请换个文件名或打开其他会话日志。',
  ],
  nodata: [
    'No versions here. Open a JSONL log with file writes, reads or edits.',
    '没找到候选版本。请打开含文件写入、读取或编辑的 JSONL 日志。',
  ],
  large: ['Preview shortened. Saving includes the entire selected text.', '预览已截短，下载保留所选全文。'],
  current: ['Latest in these logs', '日志内最新候选'],
  older: ['Compared with latest', '对比日志内最新版本'],
  same: ['Same lines as latest', '与最新候选的内容逐行相同'],
  limited: ['Large comparison. Showing the selected text.', '对比内容过大，仅显示所选原文。'],
  fragment: [
    'Fragment only. The original file could not be reconstructed.',
    '只有改动片段，不能当成整份文件。',
  ],
  proposed: ['Unconfirmed call. The change may never have run.', '未确认操作，可能从未实际执行。'],
  snapshot: ['Full text recorded in a write.', '来自完整写入记录。'],
  read: ['Captured by a read. Line endings may differ.', '来自完整读取，换行格式可能不同。'],
  before: ['Original text just before the overwrite.', '被覆盖前的原文。'],
  deleted: ['Text recorded by Codex before deleting this file.', 'Codex 删除该文件前记录的原文。'],
  replay: [
    'Rebuilt from edits. Check for changes outside the log.',
    '根据编辑记录重建，请核对日志之外的改动。',
  ],
  noTime: ['Unknown time', '时间未知'],
  empty: ['Empty file', '空文件'],
  zstd: [
    'Compressed preview. Use the Node 24 CLI to verify Zstandard checksums.',
    '正在预览压缩日志。如需校验 Zstandard 校验和，请用 Node 24 命令行版。',
  ],
  cap: ['Preview limit reached. Use the CLI for more results.', '已达到预览上限，请用命令行查看更多结果。'],
  errors: [
    'Some data was unreadable or unsupported. Results may be incomplete.',
    '有部分记录无法读取或不支持，结果可能不完整。',
  ],
  titles: [
    '',
    {
      read: '完整读取',
      write: '完整写入',
      before: '覆盖前',
      deleted: '删除前',
      patch: '补丁重建',
      edit: '编辑重建',
      missing: '缺失原稿',
      conflict: '内容冲突',
    },
  ],
}
const $ = (id) => document.getElementById(id)
const el = (tag, cls = '', text = '') => {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}
let lang = navigator.language.startsWith('zh') ? 1 : 0
const t = (key) => words[key][lang]
let demo = true,
  scanning = false,
  scope = '',
  groups = new Map(),
  selected = '',
  current = 0,
  preferDiff = true,
  countLogs = 0,
  active = null
let warnings = new Set(),
  toastTimer
const shortName = (s) => s.split(/[\\/]/).pop()
const folderSupport = 'webkitdirectory' in $('directory')
const windows = navigator.userAgent.includes('Windows')
if (windows) {
  for (const entry of document.querySelectorAll('#about dd'))
    entry.textContent = entry.textContent.replace('~', '%USERPROFILE%').replaceAll('/', '\\')
  document.querySelector('[data-t="guide1"]').dataset.t = 'windows'
}
$('find-folder').hidden = !folderSupport
if (!folderSupport) $('open').className = 'primary'
function notice(s) {
  $('notice').hidden = !s
  $('notice').textContent = s
}
function tell(s) {
  clearTimeout(toastTimer)
  $('toast').textContent = s
  $('toast').hidden = false
  toastTimer = setTimeout(() => ($('toast').hidden = true), 2400)
}
function translate() {
  document.documentElement.lang = lang ? 'zh' : 'en'
  $('lang').textContent = lang ? 'EN' : '中文'
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(node.dataset.t)
  $('copy').title = t('copy')
  $('copy').setAttribute('aria-label', t('copy'))
  $('files').setAttribute('aria-label', t('choose'))
  $('code').setAttribute('aria-label', t('plain'))
}
function update() {
  $('filter').hidden = !!scope
  $('rescan').hidden = !scope
  $('rescan').querySelector('span').textContent = safe(scope)
  $('rescan').title = t('another')
  $('filter').placeholder = t(demo ? 'demoFilter' : 'filter')
  $('filter').setAttribute('aria-label', $('filter').placeholder)
  let size = 0
  for (const list of groups.values()) size += list.length
  $('summary').textContent = lang
    ? countLogs + ' 份日志 · ' + groups.size + ' 个文件 · ' + size + ' 条记录'
    : countLogs +
      ' log' +
      (countLogs === 1 ? '' : 's') +
      ' · ' +
      groups.size +
      ' file' +
      (groups.size === 1 ? '' : 's') +
      ' · ' +
      size +
      ' record' +
      (size === 1 ? '' : 's')
  $('mode').textContent = t(demo ? 'demo' : scope ? 'folder' : 'live')
  $('mode').classList.toggle('live', !demo)
  $('clear').hidden = demo
  $('clear').textContent = t(scanning ? 'cancel' : 'clear')
  if (scanning) $('summary').textContent = t('checking')
  notice([...warnings].map(t).join(' ') || (!scope && !groups.size ? t('nodata') : ''))
  filter()
}
function filter() {
  const query = $('filter').value.trim().toLowerCase().replaceAll('\\', '/')
  const select = $('files')
  const names = [...groups.keys()].filter((k) =>
    groups.get(k)[0].path.toLowerCase().replaceAll('\\', '/').includes(query),
  )
  select.replaceChildren()
  for (const k of names) {
    const v = groups.get(k)[0]
    const name = shortName(v.path),
      parent = v.path.slice(0, -name.length)
    const option = el(
      'option',
      '',
      safe(name + (parent ? ' · ' + parent : '') + (k.includes('\0') ? ' · ' + v.log : '')),
    )
    option.value = k
    select.append(option)
  }
  if (!names.includes(selected)) {
    selected = names[0] ?? ''
    current = 0
  }
  select.value = selected
  select.title = selected ? safe(groups.get(selected)[0].path) : ''
  draw()
}
function stamp(v, dates) {
  if (!v.time) return t('noTime')
  return (dates ? v.time.slice(0, 10) + ' · ' : '') + v.time.slice(11, 16) + ' UTC'
}
let partVersion,
  parts = []
function choosePart(v) {
  const box = $('part')
  const index = partVersion === v ? box.selectedIndex : 0
  if (partVersion !== v) {
    parts = removedParts(v)
    partVersion = v
  }
  box.hidden = v?.kind !== 'fragment'
  $('tabs').hidden = !box.hidden
  $('save').querySelector('span').textContent = t(box.hidden ? 'save' : 'savePiece')
  box.setAttribute('aria-label', t('removed'))
  if (box.hidden) return
  box.replaceChildren()
  for (let i = 0; i < Math.min(500, parts.length); i++) {
    const option = el('option', '', t('removed') + ' ' + (i + 1) + ' / ' + parts.length)
    option.value = String(i)
    box.append(option)
  }
  const raw = el('option', '', t('raw'))
  raw.value = 'all'
  box.append(raw)
  box.selectedIndex = Math.max(index, 0)
}
function selectedText() {
  const n = $('part').value
  return parts[Number(n)] ?? chosen().body
}
function chosen() {
  return groups.get(selected)?.[current]
}
function draw() {
  const list = groups.get(selected) ?? [],
    v = list[current]
  choosePart(v)
  const history = $('versions')
  const dates = new Set(list.map((x) => x.time.slice(0, 10))).size > 1
  history.replaceChildren()
  $('count').textContent = list.length
  const windowStart = Math.max(0, current - 70)
  function jump(target, label) {
    const btn = el('button', '', label)
    btn.onclick = () => {
      current = target
      draw()
    }
    history.append(btn)
  }
  if (windowStart) jump(windowStart - 1, lang ? '更新的记录' : 'Newer records')
  list.slice(windowStart, windowStart + 150).forEach((item, i) => {
    const n = i + windowStart
    const btn = el('button', 'version')
    btn.setAttribute('aria-pressed', n === current)
    const who = item.source === 'Claude' ? 'Claude Code' : item.source
    const reason = lang ? t('titles')[item.reason] : title(item)
    btn.append(
      el('b', '', reason + (item.proposed ? ' ?' : '')),
      el('span', '', who + ' · ' + stamp(item, dates)),
    )
    btn.title = safe(item.log) + ' #' + item.line
    btn.onclick = () => {
      current = n
      draw()
      history.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true })
    }
    history.append(btn)
  })
  if (windowStart + 150 < list.length) jump(windowStart + 150, lang ? '更早的记录' : 'Older records')
  const pin = history.querySelector('[aria-pressed=true]')
  if (pin) {
    const r = pin.getBoundingClientRect(),
      box = history.getBoundingClientRect()
    if (r.left < box.left || r.right > box.right) history.scrollLeft += r.left - box.left - 12
    if (r.top < box.top || r.bottom > box.bottom) history.scrollTop += r.top - box.top - 5
  }
  const code = $('code')
  code.replaceChildren()
  code.scrollTop = 0
  code.scrollLeft = 0
  $('filename').textContent = v ? safe(shortName(v.path)) : '—'
  $('dirname').textContent = v ? safe(v.path.slice(0, -shortName(v.path).length)) : ''
  $('save').disabled = $('copy').disabled = !v
  const latest = list.find((x) => x.kind !== 'fragment')
  const canDiff = v && v.kind !== 'fragment' && latest && latest !== v
  $('diff').disabled = !canDiff
  let diff = canDiff && preferDiff
  let rows = diff ? difference(latest.body, v.body) : null
  const tooBig = diff && !rows
  diff = !!rows
  $('diff').setAttribute('aria-pressed', diff)
  $('plain').setAttribute('aria-pressed', !diff)
  $('delta').textContent = ''
  $('source').textContent = ''
  $('status').textContent = ''
  if (!v) {
    if (scanning) {
      code.append(el('div', 'empty', t('loading')))
      return
    }
    const key = demo ? 'noExample' : scope ? (countLogs ? 'noFolderMatch' : 'noLogs') : 'none'
    const empty = el('div', 'empty', t(key))
    if (folderSupport) {
      const again = el('button', '', t(scope ? 'another' : 'searchFolder'))
      again.id = 'again'
      again.onclick = () => showLookup(true)
      empty.append(again)
    }
    code.append(empty)
    return
  }
  const msg =
    v.kind === 'fragment'
      ? 'fragment'
      : v.proposed
        ? 'proposed'
        : v.reason === 'read' || v.reason === 'before' || v.reason === 'deleted'
          ? v.reason
          : v.kind
  $('status').textContent = t(msg) + (msg === 'fragment' && v.proposed ? ' ' + t('proposed') : '')
  $('status').className = msg === 'fragment' || v.proposed ? 'warn' : ''
  $('source').textContent = safe(v.log) + ' #' + v.line
  if (diff) {
    const plus = rows.filter((r) => r[0] === 'add').length,
      minus = rows.filter((r) => r[0] === 'del').length
    $('delta').textContent = plus + minus ? t('older') + '   +' + plus + '  −' + minus : t('same')
  } else {
    rows = split(selectedText().slice(0, 200000)).map((s, i) => ['', i + 1, s])
    $('delta').textContent = tooBig ? t('limited') : v === latest ? t('current') : stamp(v, dates)
  }
  const container = el('div', 'lines')
  for (const [kind, number, line] of rows.slice(0, 2400)) {
    const row = el('div', 'row ' + kind)
    row.append(
      el('i', '', number),
      el('b', '', kind === 'del' ? '−' : kind === 'add' ? '+' : ''),
      el('span', '', safe(line)),
    )
    container.append(row)
  }
  code.append(container)
  if (!rows.length) code.append(el('div', 'empty', t('empty')))
  if (rows.length > 2400 || (!diff && selectedText().length > 200000))
    code.append(el('div', 'empty', t('large')))
}
// Browser support for Zstandard varies. The bundled fallback never fetches
// code and yields after small blocks so a new selection can cancel a scan.
async function* inflate(chunks, signal) {
  let ready = [],
    total = 0,
    buffered = 0
  const stream = new globalThis.fzstd.Decompress((chunk) => {
    total += chunk.length
    buffered += chunk.length
    if (total > 256 * 1024 * 1024 || buffered > 16 * 1024 * 1024) throw new RangeError('limit')
    if (chunk.length) ready.push(chunk.slice())
  })
  for await (const buf of chunks) {
    for (let pos = 0; pos < buf.length; pos += 16384) {
      signal.throwIfAborted()
      stream.push(buf.subarray(pos, pos + 16384))
      yield* ready
      ready = []
      buffered = 0
    }
  }
  stream.push(new Uint8Array(), true)
  yield* ready
}

async function load(files, needle = '') {
  active?.abort()
  const control = (active = new AbortController())
  const { signal } = control
  const keep = files && !needle ? scope || $('filter').value : ''
  scanning = true
  demo = !files
  scope = needle
  groups = new Map()
  warnings = new Set()
  current = countLogs = 0
  selected = ''
  $('filter').value = keep
  update()
  $('desk').setAttribute('aria-busy', 'true')
  $('desk').inert = true
  $('lang').disabled = true
  notice(t('loading'))
  const input = files ?? example()
  let storage = 0,
    count = 0,
    scanned = 0,
    tick = 0
  for (const log of input) {
    if (signal.aborted) return
    try {
      const id = countLogs++
      let chunks = log.data ? [log.data] : log.stream()
      if (!log.data && /\.zstd?$/i.test(log.name)) {
        try {
          chunks = chunks.pipeThrough(new DecompressionStream('zstd'))
        } catch {
          warnings.add('zstd')
          chunks = inflate(chunks, signal)
        }
      }
      const result = await scan(
        chunks,
        (v) => {
          if (needle && !matches(v.path, needle)) return
          storage += v.body.length + v.path.length
          if (++count > 16000 || storage > 32 * 1024 * 1024) throw new RangeError('limit')
          const key = /^(?:[a-z]:[\\/]|\/|\\\\)/i.test(v.path) ? v.path : id + '\0' + v.path
          if (!groups.has(key)) groups.set(key, [])
          groups.get(key).push({ ...v, log: log.webkitRelativePath || log.name })
        },
        {
          signal,
          onProgress: async (bytes) => {
            if (performance.now() - tick > 60) {
              tick = performance.now()
              notice(
                t('loading') +
                  ' ' +
                  countLogs +
                  ' / ' +
                  input.length +
                  ' · ' +
                  ((scanned + bytes) / 1048576).toFixed(1) +
                  ' MiB',
              )
              await new Promise((resolve) => setTimeout(resolve, 0))
            }
          },
        },
      )
      scanned += result.bytes
      if (result.bad || result.skipped || result.unsupported || result.unmatched) warnings.add('errors')
    } catch (e) {
      if (signal.aborted) return
      if (e instanceof RangeError && e.message === 'limit') {
        warnings.add('cap')
        break
      }
      warnings.add('errors')
    }
  }
  if (signal.aborted) return
  scanning = false
  for (const list of groups.values()) list.sort(compare)
  selected = groups.keys().next().value ?? ''
  const list = groups.get(selected) ?? []
  current = Math.max(
    0,
    list.findIndex((v) => v.reason === 'before'),
  )
  preferDiff = true
  update()
  $('desk').inert = false
  $('lang').disabled = false
  $('desk').setAttribute('aria-busy', 'false')
}
$('filter').oninput = filter
$('part').onchange = draw
$('files').onchange = (e) => {
  selected = e.target.value
  current = 0
  filter()
}
$('diff').onclick = () => {
  preferDiff = true
  draw()
}
$('plain').onclick = () => {
  preferDiff = false
  draw()
}
$('lang').onclick = () => {
  lang = 1 - lang
  translate()
  update()
}
function showLookup(search) {
  $('lookup').hidden = $('folder-action').hidden = !search
  $('tips').hidden = search
  $('dialog-title').textContent = t(search ? 'searchFolder' : 'guide')
  $('needle').value = scope || $('filter').value.trim()
  $('about').showModal()
  if (search) {
    $('needle').focus()
    $('needle').select()
  }
}
$('guide').onclick = () => showLookup(false)
$('find-folder').onclick = $('rescan').onclick = () => showLookup(true)
$('lookup').onsubmit = (e) => {
  e.preventDefault()
  if (!$('needle').value.trim()) {
    $('needle').value = ''
    $('needle').reportValidity()
    return
  }
  $('directory').click()
}
$('directory').onchange = (e) => {
  if (!e.target.files.length) return
  const logs = [...e.target.files].filter((file) => /\.jsonl(?:\.zstd?)?$/i.test(file.name))
  e.target.value = ''
  const needle = $('needle').value.trim()
  $('about').close()
  if (needle) load(logs, needle)
}
$('about').onclose = () => {
  $('needle').value = ''
}
$('open').onclick = () => $('picker').click()
$('picker').onchange = (e) => {
  const list = [...e.target.files]
  e.target.value = ''
  if (list.length) load(list)
}
$('clear').onclick = () => load()
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(selectedText())
    tell(t('copied'))
  } catch {
    tell(t('noCopy'))
  }
}
$('save').onclick = () => {
  const v = chosen()
  const a = el('a')
  a.href = URL.createObjectURL(new Blob([selectedText()], { type: 'text/plain;charset=utf-8' }))
  a.download =
    'lostpatch-' +
    shortName(v.path)
      .replace(/[^\p{L}\p{N}_.-]/gu, '_')
      .slice(0, 90) +
    (v.kind === 'fragment' ? '.fragment' : '.recovered') +
    '.txt'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
window.ondragover = (e) => {
  e.preventDefault()
  $('overlay').hidden = false
}
window.ondragleave = (e) => {
  if (!e.relatedTarget) $('overlay').hidden = true
}
window.ondrop = (e) => {
  e.preventDefault()
  $('overlay').hidden = true
  if (e.dataTransfer.files.length) load([...e.dataTransfer.files])
}
translate()
load()
