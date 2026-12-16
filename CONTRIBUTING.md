# Contributing to LostPatch

The most useful bug report is a tiny **invented** transcript that shows a missing version or a wrong reconstruction.

1. Start from [the three sample sessions](src/demo.mjs). Replace every path and code snippet with invented values. Never upload a real log or a screenshot of private history.
2. Include the client, version, operating system and what you expected to recover. Say which text was recorded and which text you expected LostPatch to reconstruct.
3. Add a failing example in [test/session.test.mjs](test/session.test.mjs) or [test/replay.test.mjs](test/replay.test.mjs). When possible, extend the [generated cases](test/properties.test.mjs) too.
4. Run `npm ci --ignore-scripts`, `node --test` and `node scripts/build.mjs`. Open `dist/index.html` offline. Changes to the parser should work identically in the browser and CLI.

Keep parsing separate from filesystem access. The parser takes untrusted data and must never run a command, fetch a resource, or open a path supplied by a transcript. When evidence is missing, prefer a clearly labelled fragment over a plausible-looking file.

For a privacy or security issue, use GitHub's **Report a vulnerability** option if available. If it isn't available, open a public issue asking for a private contact without posting sensitive details.
