feat: Default connected apps (composio) off for new bots (mod patch 4)

Summary

- Add `composio: false,` to `createBot()`'s returned bot literal in `server/store.ts`, right after `unread: false,`, exactly where the workbench plan's Patch 4 places it
- Log the `[mod] created bot with connected apps (composio) off by default` marker (bot name included) right after the literal; in the packaged desktop it reaches `server.log` through the server child's output stream
- Add a store test asserting a freshly created bot has the `composio` field present and `false`, persisting it across a reload (verified to fail on revert)
- Update one assertion in the existing "persists per-bot connector tool grants without touching legacy records" case whose assumption the patch changes (a `createBot`-made bot now carries `composio: false` instead of leaving the field absent)
- Do not touch `applyTeamSetup()`'s existing `composio: false` and skip the plan's optional `connectorTools: {}` extra, per the implementor instructions

Problem: `createBot()` - the standard creation path for every new bot, UI and API alike - left `composio` absent from the record, so the server's `bot.composio !== false` gates treated every new bot as enabled-by-config; connected apps would auto-attach on a fresh bot once configured, and nothing logged or tested the default
Solution: Insert the plan's exact `composio: false` line into the bot literal, emit the `[mod]` warn line after it, and lock the default in with an assert test in the existing store test file

Details (Detailed Breakdown)

Big Picture Solution:

This is patch 4 of the 9-patch mod branch `mod/v0.1.114-9-patches`, cut from tag `v0.1.114`, applied after the host-driver patch (patch 3). Every consumer that tests `composio !== false` (`server/index.ts` enabled/caps/turn gates, `server/bot-overview.ts`, the UI gates) now sees `false` for freshly created bots, so connected apps start off; a bot can still be switched on per-bot afterwards (`server/routes/bot-patch.ts` accepts `composio` booleans), so the patch changes the default, not the capability. Existing bots are untouched: their records kept working on the field being absent, and the patch does not touch the load path. Trade-off accepted per the plan: an old bot's `composio` stays absent - unchanged behavior for existing bots - while new bots carry the explicit falsy value.

Key Context & Pivotal Moments:

- The plan's Patch 4 first claims "no existing test must change; optionally add one asserting a `createBot()` result has `composio: false`". Running the store tests after the edit proved that claim wrong on one line: `server/store.test.ts`'s "persists per-bot connector tool grants without touching legacy records" case builds its "legacy" bot with `createBot()` and asserts `reloaded.bot(legacy.id)?.composio` is `undefined`. With the patch, that bot legitimately carries `composio: false` at creation. Minimal fix applied: the one assertion becomes `toBe(false)`; the test's real intent - patching one bot must not dirty an unrelated bot's records, especially not its `connectorTools` - is untouched and still asserted. A real pre-patch legacy record on disk is not what that test constructs, so no other behavior hangs on the old `undefined` expectation.
- The dev's standing rule (verbatim, applies to every patch): "every patch should have logging so when we check logs, we can easily see that it's our fork's doing.. another thing is asserts and basic tests to make sure that each patch is testable". The plan's Patch 4 already includes the `[mod]` console.warn with the bot's name; in dev it goes to the server console, in the packaged desktop to `server.log` (the server child's output, per `electron/main.mjs`'s log stream), so every bot creation proves the fork's doing in the logs.
- The plan names `server/store.test.ts` as the test home and notes its existing `composio` coverage touches `patchBot` persistence and the `applyTeamSetup` path only. The new test sits next to `createBot seeds a greeting without promising engine-specific tools`, the existing create-path case. The optional `connectorTools: {}` extra the plan mentions was explicitly excluded per the implementor instructions, and `applyTeamSetup()`'s own `composio: false` (a separate creation path already covered at `store.test.ts` line ~2425) was not touched.
- Red/green check: removing the inserted `composio: false,` line and re-running the store tests failed exactly the new test (`"composio" in bot` expected true, received false) - the test provably fails on revert; restoring the line made everything pass again.

Specific Changes and Rationale:

1. **server/store.ts - `createBot()` bot literal**:
   - How: `composio: false,` inserted after `unread: false,` and before `modelSelection: this.newBotSelection(profile.modelSelection)`, exactly the position the plan specifies.
   - Why: the create path now matches `applyTeamSetup()`'s create branch default; absent-means-configured becomes false for every new bot.
2. **server/store.ts - the `[mod]` log line**:
   - How: `console.warn("[mod] created bot with connected apps (composio) off by default:", name);` immediately after the literal, before the `if (section) bot.section = section;` line.
   - Why: the standing logging rule: one line per creation, with the bot's name, marking the fork's doing in the server output (`server.log` in the packaged desktop).
3. **server/store.test.ts - new create-path test**:
   - How: `it("createBot defaults connected apps (composio) off", ...)` after the greeting-seeding case: asserts `"composio" in bot` is true (present, not merely falsy), `bot.composio` is `false`, and a reloaded `Store` still reports `composio: false` for that bot id.
   - Why: closes the patch's test gap in the plan-named file; the presence check distinguishes the new explicit default from the old absent field.
4. **server/store.test.ts - one existing assertion**:
   - How: `expect(reloaded.bot(legacy.id)?.composio).toBeUndefined();` becomes `.toBe(false);` with a `[mod]` comment; the `connectorTools` untouched assertion (also verified persistent across reload) stays exactly as-is.
   - Why: the only ground-truth contradiction between the patch and the plan's "no existing test must change" line; the controlled assertion update keeps the test's actual guard intact.

Testing Notes (Executed):

- `pnpm typecheck` - passed (exit 0; the pnpm engines warning `wanted node >=24, current 22.19.0` is expected noise on this machine).
- `pnpm lint` (`oxlint --deny-warnings .`) - clean (exit 0).
- `pnpm exec vitest run server/store.test.ts` - 143 passed + 1 skipped (144), all green after the one-assertion adjustment; the `[mod]` creation warn appears in the captured test stderr output.
- Regression for patches 1 and 3: `pnpm exec vitest run electron/updater.test.mjs electron/cua-main-wiring.test.mjs` - 2 files, 10 tests, all passed (and all three files together: 153 passed + 1 skipped, exit 0).
- Red check: removing the inserted `composio: false,` line then re-running the store suite - 2 failed (the new test's `"composio" in bot` check and the adjusted assertion), exit 1; line restored, everything green again.

Future Plans:

- Patches 5-9 of the plan follow in order (model preference, directory fetch, the PR port, deletion locks, attach-only).
- The dev runs the packaged exe himself; the plan's runtime verification (create a bot in the UI, settings show Connected apps off, the POST `/api/bots` response carries `"composio": false`, the `[mod]` line in `server.log`) is his to observe.

Breaking Changes:

- Behavior: every newly created bot (UI and API) starts with connected apps off until switched on per-bot; existing bots are unaffected (intended).
- None for wire shapes: `composio` was already an accepted optional `BotRecord` field with no schema change.
