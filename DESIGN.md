# What counts as a recoverable version?

Suppose a log contains an edit replacing `price` with `total`. The file is gone. That edit tells us two strings but nothing about the rest of the file. LostPatch can export the edit as a fragment. It needs more evidence before it can offer a full version.

## Evidence chain

[stream.mjs](src/stream.mjs) splits bytes on newlines before decoding UTF-8. A damaged or oversized row invalidates live reconstruction state. [session.mjs](src/session.mjs) pairs operations with results within one input log. A new session starts a new chain.

| Input | Result |
| --- | --- |
| Failed call or no corresponding result | Omit that attempt |
| Full write, supported complete read or Claude before-image | Store a text candidate for that source and path |
| Unique literal edit or matching patch | Apply against that base, then keep the derived candidate |
| Ambiguous, overlapping or missing edit context | Emit a fragment and forget that base |
| Successful Codex deletion with recorded text | Offer the text from just before deletion. Forget the base even when no text survives. |
| Unconfirmed patch within a JavaScript wrapper | Flag the candidate and all descendants until a new snapshot |

File labels never authorize filesystem access. Each log gets its own session object. The viewer can group identical absolute labels across logs to compare them. Two machines may have the same labels. Check the source log and line before using a version.

## Counterexamples worth keeping

- The text `aa` occurs twice in `aaa` when overlaps count. A single replacement is ambiguous.
- A hunk anchored to `target()` might uniquely match a different function in a stale base. A missing anchor blocks replay.
- Two live calls may share an identifier in a malformed transcript. Drop the pending chain instead of assigning the first result to the second call.
- Codex can record complete file content even when a deletion fails. Check the outcome before treating the content as a version. A completed file change can arrive between the original request and the generic tool output. Count it once.
- Desktop wrappers can have a different ID from the patch they execute. While a wrapper is pending, a native event supersedes proposed changes for its exact paths. Other paths in a multi-file proposal remain unconfirmed. This conservative rule can discard an unrelated pending proposal for the same path. A late event that arrives after the wrapper has already finished can still be ambiguous.
- A terminal or human edit can happen between two successful recorded edits without touching their context. Both patches can apply cleanly and the reconstruction can still be stale. No parser can infer the unrecorded edit from these events alone.
- A read can omit the last newline or normalize CRLF. A text match does not necessarily imply byte identity.

[replay.mjs](src/replay.mjs) parses a subset of Codex patches. It extracts literal strings from supported wrappers without evaluating expressions. It does not guess at dynamic content. The parser intentionally skips some shell writes, partial reads, non-text formats and incomplete patches. Unrecognized client formats may be ignored silently.

## Claude Code backup lookup

`--claude-backups` is an opt-in CLI mode. It reads no transcripts and uses the original absolute path supplied by the caller as a lookup key. It never opens the original file. On local checkpoints we observed a prefix equal to the first 16 hexadecimal digits of SHA-256 over the UTF-8 path, followed by `@v` and a version number. An [independent investigation](https://claudectl.space/blog/reading-claude-codes-own-state) reports the same convention. Claude Code documents [checkpoints](https://code.claude.com/docs/en/checkpointing), but this storage layout may change.

The search enumerates only immediate session directories with UUID names under the chosen file-history root. It skips symlinks and rejects missing hard links. When the same file appears under several matching session directories, the CLI compares file identity and link count before reading it once. Only regular UTF-8 text up to 4 MiB is supported, including empty files. Paths are case-sensitive. A short path hash can collide, timestamps can change when copying files, and different sessions can contain the same version number. Review the result.

## Bounds

Each JSONL row can occupy up to 16 MiB. An individual candidate is limited to 4,194,304 UTF-16 code units. Each session retains up to 8,000 current file bases within a 24 Mi code-unit budget. Older bases can be evicted. Zstandard input is decoded locally. Large archives may still consume substantial time and memory. Choose trusted local logs.

The browser lists up to 16,000 records with a 32 Mi code-unit display budget. Exact line comparisons are limited to small files. For larger files the viewer shortens previews and downloads the entire selected candidate. A fragment download still contains only that fragment.

Browsers without a native Zstandard stream use [fzstd](https://github.com/101arrowz/fzstd) 0.1.1, pinned in the lockfile and bundled with its MIT notice. The build restricts its window to 32 MiB. The fallback limits output to 256 MiB per log and 16 MiB per input slice. It does not validate frame checksums. Use the Node 24 CLI for checksum verification. The CLI uses only Node built-ins.

## Reproduce the checks

```sh
npm ci --ignore-scripts
node --test
node scripts/build.mjs
node dist/lostpatch.mjs --demo --json
python scripts/pack-skill.py
```

The optional final command packages the standalone CLI, MIT license and skill instructions. Python uses only its standard library.

The seeded tests include 1,000 edit and patch round trips, 4,000 state transitions, 1,000 Codex deletion cases, 1,000 nested desktop operations, 1,000 deleted-span examples and 500 comparisons with repeated lines. They are bounded checks. They do not prove recovery on arbitrary transcripts.

With Playwright for Python and its Chromium browser already installed, run `python scripts/check-browser.py`. Set `BROWSER_CHANNEL=msedge` to use an installed Microsoft Edge. The smoke test runs offline, uses synthetic logs, checks two languages and four widths, and compares downloads byte for byte.

## Related projects

[claude-file-recovery](https://github.com/hjtenklooster/claude-file-recovery) offers an interactive terminal and point-in-time extraction for Claude Code logs. [DSH OPS](https://github.com/T-Auto/dsh-ops) provides an additional edit format supported by this project. LostPatch uses an independent implementation and includes no source logs.
