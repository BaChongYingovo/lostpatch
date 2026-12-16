# A real session, three versions, no Git commit

During development we used Codex to edit a disposable file called `lp-forecast-demo.mjs`. We wrote down its SHA-256 after each edit. The file lived outside Git. We kept the real session log private.

The question was whether LostPatch could find the **middle** version, even though the last edit removed most of its body.

## What happened

1. An add-file patch created a function that calculated a mean.
2. A patch stored in a JavaScript constant changed it to calculate a median. This was the version we wanted to recover.
3. A final patch replaced the implementation with `return 0`.

Using the installed v0.2.0 CLI we searched for the filename alone. It found one snapshot and two replays. We saved them to three different text files. **All three matched the digests recorded before recovery.** The file on disk still returned zero.

| Version | Evidence | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Mean | Add-file text | 224 | `805a91230524cbce533bd63026f5a715159a9f6d2b4efa57a4d6b03aab97ca83` |
| Median | First replay | 309 | `8a3070e2a913b85b712cc40d8da24e83e709c2781e166394a2e6c9e2c12d03c0` |
| Return zero | Second replay | 49 | `b50950459281f84d36c38369240f4fd35ecab6044edf360fd4676be3dee57d49` |

All three were labelled unconfirmed because this Codex session used JavaScript wrappers. The hashes let us confirm this particular result independently. Without those hashes, we would have needed to inspect each candidate.

## What the middle version contained

```js
export function forecast(samples) {
  const valid = samples.filter(Number.isFinite)
  if (!valid.length) return null
  const ordered = valid.toSorted((a, b) => a - b)
  const middle = Math.floor(ordered.length / 2)
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2
}
```

The example uses UTF-8, LF line endings and one final newline. Compare a saved candidate with the expected digest using Node.

```sh
node -e "const fs=require('node:fs'), crypto=require('node:crypto'); console.log(crypto.createHash('sha256').update(fs.readFileSync('median.txt')).digest('hex'))"
```

## Try a controlled recovery

Use a scratch directory with an invented file. Avoid doing this with your work in progress. Have your coding agent create the file and edit it twice using its patch tool in a single session. Record a digest after each edit. Once the session has been written to disk, search by the file's name.

```sh
node lostpatch.mjs lp-forecast-demo.mjs
node lostpatch.mjs lp-forecast-demo.mjs --save ID --out median.txt
```

Use the ID from your own listing. If this client wrote its changes through a shell command, pruned the logs, or never recorded the base, results will differ. You can also run `node lostpatch.mjs --demo` to try a separate built-in example without starting a coding agent.

This controlled recovery from one real log cannot establish a success rate. A shell edit or a human edit between recorded patches can make a replay silently stale.

## When the same edit appears twice

We kept the original three reference digests. When we ran the same log through v0.3.0, it returned six entries but only **two** of the three distinct reference texts. The client had recorded both an outer `exec` proposal and a nested `FileChange` with another ID. Applying the proposal after the recorded change broke the next replay.

In v0.4.0, a file-change event takes precedence over still-pending wrapper proposals for the same path. The corrected CLI and the offline viewer both returned all three reference texts, with no duplicate entry. The regression is covered by a [three-edit test](test/session.test.mjs) and [1,000 generated operations](test/properties.test.mjs).

If you used v0.3.0, keep any copies you already reviewed and search again. Some speculative versions can disappear when a recorded outcome supersedes a proposal. Missing or ambiguous edits can still leave only fragments.

## A file the agent only deleted

We created an untracked 44-byte UTF-8 file **before** starting Codex CLI. The CLI then created and edited a second file, and deleted the first. A loopback test server supplied fixed tool calls. Codex CLI executed them and wrote its own session logs. No model evaluated the results.

We ran this exercise with Codex CLI `0.171.0` and `0.178.0-alpha.5` on Windows. Each successful run produced three reference states. Seven other runs failed to make the requested edits, including cases where the tool was unavailable or writing was blocked.

| Same nine logs, queried for both files | v0.2.0 | Updated parser |
| --- | ---: | ---: |
| Exported versions that matched the independent SHA-256, out of six | 4 | 6 |
| Of those, files that existed before the session and were deleted | 0 | 2 |
| Candidates from seven unsuccessful runs, including unconfirmed ones | 9 | 0 |

For these clients the crucial record was `item_completed` with a `FileChange` item. Both a failed and a successful deletion could contain the **same** file body. LostPatch checks the outcome and uses the recorded text only for a confirmed deletion. Codex's [file change types](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/protocol.rs) and [history policy](https://github.com/openai/codex/blob/main/codex-rs/rollout/src/policy.rs) may evolve.

To try this format without deleting anything, choose `coupon.ts` in the [example](https://bachongyingovo.github.io/lostpatch/) or run `node lostpatch.mjs --demo coupon.ts`. The sample contains one invented deletion event. A shell command that removes a file may leave no such text.
