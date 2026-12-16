// Inline our own modules so the viewer also works as a file:// download.
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const root = new URL('../', import.meta.url)
const read = async (path) => (await readFile(new URL(path, root), 'utf8')).replaceAll('\r\n', '\n')
const sha = (s) => createHash('sha256').update(s).digest('base64')
const style = await read('web/style.css')
// Inline the pinned MIT-licensed fallback. Restrict its existing maximum
// decompression window to 32 MiB, including for concatenated frames.
const license = await read('node_modules/fzstd/LICENSE')
const upstream = await read('node_modules/fzstd/umd/index.js')
const cap = '>' + 0x7fe00000 + '&&'
if (upstream.split(cap).length !== 2) throw new Error('Review fzstd window limit before upgrading')
const zstd =
  '/*! fzstd 0.1.1 (window capped at 32 MiB)\n' +
  license +
  '*/\n' +
  upstream.replace(cap, '>33554432&&') +
  ';\n'
const paths = [
  'src/replay.mjs',
  'src/session.mjs',
  'src/stream.mjs',
  'src/demo.mjs',
  'src/present.mjs',
  'web/diff.mjs',
  'web/view.mjs',
]
const modules = await Promise.all(paths.map(read))
const script =
  zstd +
  "(()=>{\n'use strict'\n" +
  modules.map((s) => s.replace(/^import [^\n]*\n/gm, '').replace(/^export /gm, '')).join('\n') +
  '\n})()'
if (/<\/script/i.test(script)) throw new Error('Inline script contains an HTML end tag')
const page = (await read('web/index.html'))
  .replace('@STYLEHASH@', sha(style))
  .replace('@SCRIPTHASH@', sha(script))
  .replace('@REPO@', 'https://github.com/BaChongYingovo/lostpatch')
  .replace('@STYLE@', () => style)
  .replace('@SCRIPT@', () => script)
await mkdir(new URL('dist/', root), { recursive: true })
await copyFile(new URL('assets/recovery.png', root), new URL('dist/preview.png', root))
await writeFile(new URL('dist/index.html', root), page)
// The CLI build retains only Node imports. Workers run this same file.
const cliParts = await Promise.all(
  [...paths.slice(0, 5), 'src/files.mjs', 'src/search.mjs', 'bin/lostpatch.mjs'].map(read),
)
const imports = cliParts.flatMap((code) => code.match(/^import .+ from 'node:.+'$/gm) ?? [])
const body = cliParts
  .map((s) => s.replace(/^#!.*\n|^import .*\n|^export \{.*\}\n/gm, '').replace(/^export /gm, ''))
  .join('\n')
const cli = ['#!/usr/bin/env node', ...imports, body].join('\n')
await writeFile(new URL('dist/lostpatch.mjs', root), cli, { mode: 0o755 })
await writeFile(new URL('dist/LostPatch.html', root), page)
const checksum = (name, text) => createHash('sha256').update(text).digest('hex') + '  ' + name + '\n'
await writeFile(
  new URL('dist/SHA256SUMS', root),
  checksum('LostPatch.html', page) + checksum('lostpatch.mjs', cli),
)
console.log(
  'Built dist/index.html and dist/lostpatch.mjs · ' +
    Buffer.byteLength(page) +
    ' + ' +
    Buffer.byteLength(cli) +
    ' bytes',
)
