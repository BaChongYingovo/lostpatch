# LostPatch

**Your coding agent overwrote a file. You never committed it. There may still be a copy in the session log.**

[Try the example](https://bachongyingovo.github.io/lostpatch/) · [Download the offline viewer](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/LostPatch.html) · [Get the CLI](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/lostpatch.mjs) · [中文](README.zh-CN.md)

LostPatch searches the local history that **Codex, Claude Code and DeepSeek Harness** already left behind. Pick an earlier version, see exactly what changed and save a separate text file. You can install it after the accident.

<a href="https://bachongyingovo.github.io/lostpatch/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/recovery.png">
    <img src="assets/demo.gif" alt="Find the cart calculation that an agent replaced with return 0, compare it to a Codex patch and download the previous version.">
  </picture>
</a>

[Watch the 18-second walkthrough](https://github.com/BaChongYingovo/lostpatch/releases/download/v0.1.1/LostPatch-en-US.mp4) · [Still image](assets/recovery.png)

## Try it without sharing a log

Open the [example](https://bachongyingovo.github.io/lostpatch/). In this synthetic session, a working shopping cart suddenly returns zero.

1. Select **Before write** to see what Claude Code overwrote.
2. Choose **Patch replay** to see the same implementation rebuilt independently from a Codex patch.
3. Switch to **File** and choose **Save a copy**. Check the downloaded text before using it.

**Keep your logs private.** They can contain source code, prompts and credentials. The viewer contains no analytics, external scripts or network client.

## Can't remember which session?

1. Download [LostPatch.html](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/LostPatch.html) and open it offline.
2. Select **Search a folder**. Enter a filename like `cart.ts`, or a path ending like `src/cart.ts` to narrow the results.
3. Choose the session directory for your agent. For example, select `~/.codex/sessions/` to search across dates. Choose only a folder you trust. Your browser gives the tab access to files under it.
4. Check the project path and version, then **Save a copy**. Clear the list to go back to the example.

The viewer reads JSONL logs and keeps matching versions in the results. If folder selection is unavailable, use **Open logs** or drop in individual files. Each selection replaces the previous view.

### Prefer the terminal?

With Node and npm, search by the filename you remember. The first run downloads the tool from GitHub. Your logs stay local.

```sh
npx --yes --ignore-scripts "github:BaChongYingovo/lostpatch#v0.4.0" cart.ts
```

For an offline machine, download [lostpatch.mjs](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/lostpatch.mjs). Use Node 24 for all three formats. In the download directory, run the same search.

```sh
node lostpatch.mjs cart.ts
```

The initial search prints metadata only. Narrow it to `src/cart.ts` or select a folder with `--from ./saved-logs`. Use the same query and flags for the next two commands, replacing `ID` with a listed identifier.

```sh
node lostpatch.mjs cart.ts --show ID
node lostpatch.mjs cart.ts --save ID --out cart.recovered.txt
```

A save refuses to overwrite an existing file. LostPatch never executes commands from the log, opens a path named by a log entry or writes a recovered file into your project on its own.

| Source | Default location | What can be present |
| --- | --- | --- |
| Codex | `~/.codex/sessions/` and `~/.codex/archived_sessions/` | Add-file bodies, edits and sometimes the text before a deletion |
| Claude Code | `~/.claude/projects/` | Original text from before an overwrite, full reads, writes and edits |
| DeepSeek Harness | `~/.dsh/sessions/` | Numbered complete reads, writes and edits, including OPS and v4 Zstandard logs |

On Windows, `~` is your user folder. The CLI respects `CODEX_HOME` and `CLAUDE_CONFIG_DIR`. The viewer includes a Zstandard fallback for browsers without native support. For large archives or frame checksum verification use the CLI.

## What if the agent deleted the entire file?

Choose `coupon.ts` in the [example](https://bachongyingovo.github.io/lostpatch/). Codex recorded the text just before deleting it. Look for **Before delete** even if the file was never written during that session. [We tested this with two CLI builds](RECOVERY.md#a-file-the-agent-only-deleted). A shell deletion may leave no copy.

## Claude Code log missing?

Claude Code may still have local [checkpoints](https://code.claude.com/docs/en/checkpointing). Run this separate CLI search from the original project root, or use the exact original absolute path. The file itself can be gone.

```sh
node lostpatch.mjs src/cart.ts --claude-backups
node lostpatch.mjs src/cart.ts --claude-backups --save ID --out cart.recovered.txt
```

This mode only checks `~/.claude/file-history/` (or `CLAUDE_CONFIG_DIR/file-history`). To search a copied store, add `--from /path/to/file-history`. The original path and its capitalization must match. Times are backup modification times. Verify the text. The naming convention is [an observed detail](DESIGN.md#claude-code-backup-lookup) that may change.

## Only a fragment survived?

You might still have the exact lines the agent removed. In the example, choose `tax.ts`. Switch between **Removed text** and **Raw change**. The former lets you save just `return 5` without copying the replacement or JSON metadata.

```sh
node lostpatch.mjs tax.ts --show ID --part 1
node lostpatch.mjs tax.ts --save ID --part 1 --out tax.fragment.txt
```

Each continuous run of removed lines or literal edit has its own number. Nonadjacent pieces stay separate. A patch cannot tell us whether its last removed line ended with a newline. Omit `--part` to get the raw change.

## Use it from Codex

The optional [LostPatch skill](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/lostpatch-skill.zip) bundles the same CLI. Review [its instructions](SKILL.md), then extract the `lostpatch` directory into a Codex skills folder such as `~/.agents/skills/`. Keep an existing installation if you already have one. Start a new session and try the sample first.

> Use $lostpatch on the built-in demo only. Find the version of cart.ts before it was overwritten. Save a new text copy and verify it against the patch replay.

## How much should I trust a result?

We [tried recovering three versions of one uncommitted file](RECOVERY.md) in a real Codex session. The middle version survived only as a patch. All three matched the hashes recorded at the time.

**Used v0.3.0 with Codex Desktop?** Re-scan with the current version. The [same change could be replayed twice](RECOVERY.md#when-the-same-edit-appears-twice), hiding later versions.

| Label | Evidence |
| --- | --- |
| `snapshot` | The log holds a complete text candidate. A read can normalize line endings. |
| `replay` | A recorded edit matched an earlier candidate in the **same log**, for the same path. Manual and shell edits may be missing. |
| `fragment` | The base is missing, ambiguous or inconsistent. Save the hunk as a clue, never as a replacement file. |
| `?` | The call is unconfirmed. This includes literal patches found inside JavaScript wrappers. It could be a proposal that never reached disk. |

Versions from separate logs may appear next to each other for comparison. Edits are never carried from one log to another. Known failed calls and calls with no matching result are skipped. An entry can be incomplete even when the tool reported success.

LostPatch cannot recreate bytes that weren't recorded. It doesn't run shell history, evaluate JavaScript, recover deleted logs, reconstruct binaries, or guarantee an exact filesystem snapshot. Check your editor history, Git and backups too.

**Did you get the version you needed?** [Tell us what happened](https://github.com/BaChongYingovo/lostpatch/issues/new?template=recovery-report.md). A partial recovery or a convincing wrong answer is useful to hear about too. The report is public. Leave out files, logs and paths.

## More options

```sh
node lostpatch.mjs --demo
node lostpatch.mjs cart.ts --from ./one.jsonl --from ./more --json
node lostpatch.mjs cart.ts --limit 100
```

`--json` returns metadata and scan counts, including malformed or skipped records. Treat the paths as private. Exit status is `0` for matches, `1` for no match and `2` for usage or input errors without usable results. A partial scan reports warnings. IDs depend on the log location and record, so list again if you move a log.

## Build and verify

```sh
git clone https://github.com/BaChongYingovo/lostpatch.git
cd lostpatch
npm ci --ignore-scripts
node --test
node scripts/build.mjs
node dist/lostpatch.mjs --demo
```

Node 20+ handles plain JSONL. Compressed DSH logs require a Node build with `createZstdDecompress`. [Checksums](https://github.com/BaChongYingovo/lostpatch/releases/latest/download/SHA256SUMS) cover both standalone files.

See [how reconstruction works](DESIGN.md) for limits, counterexamples and test commands. If a format is missing, [contribute a tiny synthetic log](CONTRIBUTING.md). Please never attach a real conversation.

[MIT](LICENSE)
