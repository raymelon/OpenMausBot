feat: Turn off the bot-directory.ai fetch in team scout (mod patch 6)

Summary

- Replace `fetchBotDirectory()` in `server/bot-directory.ts` with the workbench plan's Patch 6 replacement: a once-guarded `[mod]` log line and an empty directory - no request leaves the machine
- Keep the `fetcher` parameter, `parseBotDirectory`, `matchDirectoryBots` and the `BOT_DIRECTORY_URL` / `BOT_DIRECTORY_API_URL` constants untouched exactly as the plan specifies
- Drop only the pieces the plan's replacement orphans (`readBounded`, `MAX_DIRECTORY_BYTES`, the now-unused `parseJson` import) because `pnpm typecheck` and `pnpm lint` both hard-fail on them
- Log the once-guarded `[mod] bot-directory.ai fetch disabled; returning an empty directory` marker; in the packaged desktop it reaches `server.log` through the server child output stream (same path as patches 4-5)
- Rewrite the `fetchBotDirectory` assertions in `server/bot-directory.test.ts` to the new empty/no-fetch behavior (verified to fail when the source change is reverted)

Problem:

`fetchBotDirectory()` made an outbound HTTP request to `https://api.botdirectory.ai` on every team-scout directory lookup (`GET /api/teams/scout/directory`). The modded desktop thereby still contacted a third-party community bot directory the dev wants nothing to do with, and nothing in the logs separated those requests from anything else the server does.

Solution:

Applied the plan's exact empty-directory stub with the `[mod]` one-time marker, and replaced the test file's real-fetch describe block with one case asserting the mod behavior end to end: empty result, fetcher spy never called, marker logged exactly once, second call adds nothing.

Details (Detailed Breakdown)

Big Picture Solution:

Team scout keeps its shape and logic (`matchDirectoryBots` still runs against whatever `fetchBotDirectory()` returns), so the route answers `{ directory: [] }` and the directory panel renders empty instantly. The only thing that changes is where the data would come from: nothing, by the fork's explicit choice. Trade-off accepted: the team scout's community-bot suggestions are always empty under this fork - and that is a deliberate no-op, since `matchDirectoryBots([])` matches nothing by construction. This is the sixth of the nine workbench patches, standing between patch 5 (model preference) and patch 7 (the cua PR port).

Key Context & Pivotal Moments:

The plan's exact replacement, taken literally, cannot pass the two gates the same plan also demands (`pnpm typecheck`, `pnpm lint`): `tsc` runs with `noUnusedParameters`, so the kept-but-unread `fetcher` parameter is a hard error, and oxlint `--deny-warnings` denies the pieces the replacement orphans (`readBounded`, `MAX_DIRECTORY_BYTES`, `parseJson`). Both were resolved inside this patch, patch-3-style: the orphaned dead code goes, and the parameter keeps its plan-mandated name/default (`fetcher: Fetcher = fetch`) with a `void fetcher;` reference - the idiom this repo already uses for deliberately unused bindings (`server/group-goal-wait-cap.e2e.test.ts`, `src/components/VoiceNoteBubble.test.ts`). The patch's own first pass had the `[mod]` marker as a doc comment above the function; it was corrected to the plan's in-body comment so the applied block is the plan's block.

Specific Changes and Rationale:

1. **server/bot-directory.ts - `fetchBotDirectory()`**:
   - How: Function body swapped for the once-guarded `[mod]` `console.warn` and `return []`; module-level `let modDirectoryLogged = false;` added directly above it. `parseBotDirectory`, `matchDirectoryBots`, and both URL constants untouched.
   - Why: The fork must make no request to `botdirectory.ai`; the one-time marker is the fork's identifiable footprint in the logs.
   - Details: `readBounded` (the bounded-body reader), `MAX_DIRECTORY_BYTES`, and the `parseJson` import were removed - dead after the swap, and both mandatory tools refuse dead code. `server/routes/teams.ts` line 234 keeps calling `fetchBotDirectory()` unchanged; its own `bot directory lookup failed` warning can never fire now.

2. **server/bot-directory.test.ts - `describe("fetchBotDirectory")`**:
   - How: The two real-fetch cases (fetch validates + HTTP 503 passthrough; the two oversized stream cases) replaced with one case: a fetcher spy never called, an empty resolved array, the `[mod]` marker warned exactly once, and a second call adding no further warning. The now-unused `BOT_DIRECTORY_API_URL` import dropped.
   - Why: The plan names this block for rewrite; the extra once-guard assertions are the dev's standing requirement that each patch be testable through its own logging.
   - Details: `parseBotDirectory` and `matchDirectoryBots` cases stay green untouched (7 tests total in the file). No other test in the repo references the directory route or `fetchBotDirectory` outside this file.

Testing Notes (Executed):

- `pnpm typecheck` - exit 0.
- `pnpm lint` (`oxlint --deny-warnings .`) - exit 0.
- `pnpm vitest run server/bot-directory.test.ts` - 7 passed, 1 file, exit 0.
- Revert check: `git stash push -- server/bot-directory.ts` (source only, tests kept) then the same vitest run - fails exactly as the plan requires (`TypeError: Cannot read properties of undefined (reading 'ok')` from the old fetch path; fetcher called, no marker); `git stash pop` restored the patch, re-run green.
- Log-file reachability verified by wiring, not by running the app (the dev packages and runs the exe himself): `electron/main.mjs` forks the server with piped stdio (line 1206) and relays stdout/stderr through `slog()` (lines 1213-1217), which appends to `server.log` (line 556). So in the packaged desktop the marker lands as an `[err] [mod] bot-directory.ai fetch disabled; returning an empty directory` line in `server.log`; in dev it prints to the server console.

Future Plans:

Patches 7-9 of the workbench plan (the cua PR port, the deletion lock, the attach-only patch) continue on this same branch, in order.

Breaking Changes:

None. The route contract is unchanged: `GET /api/teams/scout/directory` still answers 200 with `{ directory: [] }`. The behavioral change is the fork's intended one: the suggestions list is permanently empty and no third-party request is made.
