feat: Never start the host cua driver in the desktop main process (mod patch 3)

Summary

- Replace main.mjs's `cuaReady` startCua() expression with the inert unavailable promise, so the host cua driver process never launches
- Log the `[mod] host cua driver disabled; startCua() not called` marker into `server.log` through the existing `slog()`
- Drop the now-unused `startCua` import (`stopCua`, `registerCuaIpc`, `setCuaStateListener` stay) to keep `oxlint --deny-warnings` clean
- Add `electron/cua-main-wiring.test.mjs` asserting the inert assignment, the `[mod]` marker, and zero `startCua` call sites (verified to fail on revert)

Problem:

`electron/main.mjs` unconditionally called `startCua()` before the window opens, launching the host cua driver process on the dev's own machine every launch ("This computer"). The dev runs the packaged exe himself, wants no such process, and his standing rule is that every patch must prove itself in the logs and be covered by a test - nothing covered the `cuaReady` assignment.

Solution:

Applied the workbench plan's primary call-site patch (`agent-workbench/2026-10-17-1645-openmausbot-mod-7-patches-plan.md`, Patch 3): the `cuaReady` assignment now resolves to `{ mode: "unavailable", reason: "mod: host cua driver disabled" }` without ever calling `startCua()`, one `slog()` line marks the disable in `server.log`, and a new source-level wiring test locks the change in.

Details (Detailed Breakdown)

Big Picture Solution:

This is patch 3 of the 9-patch mod branch `mod/v0.1.114-9-patches`, cut from tag `v0.1.114`, applied after the analytics patch (patch 2). Scope is exactly "This computer": the host desktop the Electron app runs on never starts a cua driver, so agents lose computer control of the host and the panel reports it unavailable. Local VM containers keep working - they are started and driven by the server's container runtime, not by `startCua()`. `registerCuaIpc()` and the `setCuaStateListener` wiring stay in place and simply report the unavailable state. Trade-off accepted per the plan: no host computer control from this app; in exchange, no driver process on the dev's machine.

Key Context & Pivotal Moments:

- The plan offers two variants for this patch: the primary call-site patch in `electron/main.mjs` and an alternative early-return at the top of `electron/cua.mjs`'s `startCua()`. The primary variant was chosen exactly as the plan recommends - it avoids touching `cua.mjs` and its darwin-gated `cua-launch.test.mjs`, which would have to change under the alternative. One variant only.
- The dev's standing rule (verbatim, applies to every patch): "every patch should have logging so when we check logs, we can easily see that it's our fork's doing.. another thing is asserts and basic tests to make sure that each patch is testable". The plan's replacement already puts the marker on `slog()`, whose stream is `server.log` in the desktop's log dir - the same file the server child's output pipes into - so the logging gap closed with the patch itself; the test gap (the plan notes nothing covers the `cuaReady` assignment) closed with the new test.
- Red/green check: stashing `electron/main.mjs` alone and re-running the new test produced exactly the expected failures (marker missing, two `startCua` mentions instead of one); popping the stash made both pass. The test provably fails if the inert assignment or the `[mod]` marker is reverted.

Specific Changes and Rationale:

1. **electron/main.mjs - the `cuaReady` assignment**:
   - How: the conditional `startCua().catch(...)` / unsupported-platform expression replaced with `slog("[mod] host cua driver disabled; startCua() not called");` followed by `cuaReady = Promise.resolve({ mode: "unavailable", reason: "mod: host cua driver disabled" });`, under the plan's `[mod]` scope comment. `registerCuaIpc()` and the `setCuaStateListener` block untouched.
   - Why: every consumer of `cuaReady` (the `cuaConnection` accessor, the smoke hook, and the local-connection call sites) resolves to the unavailable descriptor, so "This computer" renders unavailable instead of launching a driver process.
2. **electron/main.mjs - the cua.mjs import list**:
   - How: `startCua` removed from `import { startCua, stopCua, registerCuaIpc, setCuaStateListener } from "./cua.mjs";`.
   - Why: with the call site gone the import became unused, and `pnpm lint` (`oxlint --deny-warnings`) must stay clean. `stopCua` stays - the quit path still calls it.
3. **electron/cua-main-wiring.test.mjs - new test**:
   - How: reads `electron/main.mjs` source (CRLF-normalized) and asserts the `[mod]` slog line, the inert assignment line, and that `startCua` appears exactly once in the file (inside the log message - meaning no import and no call site).
   - Why: the established pattern for asserting main.mjs wiring is reading the file's source (as `electron/updater.test.mjs` does for the updater hookup); no existing electron test file covers the cua wiring (`cua-launch.test.mjs` tests `cua.mjs` runtime behavior behind a darwin gate), so the test lives in a new small vitest file, which vitest's `electron/**/*.test.mjs` include picks up automatically.

Testing Notes (Executed):

- `pnpm typecheck` - passed (exit 0; the pnpm engines warning `wanted node >=24, current 22.19.0` is expected noise on this machine).
- `pnpm lint` (`oxlint --deny-warnings .`) - clean (exit 0).
- `pnpm exec vitest run electron/cua-main-wiring.test.mjs electron/updater.test.mjs` - 2 files, 10 tests, all passed; the updater cases re-confirm patch 1 stays inert.
- Red check: `git stash push -- electron/main.mjs` then re-running the new test - both tests failed as designed (exit 1); `git stash pop` restored the patch and everything passed again.

Future Plans:

- Patches 4-9 of the plan follow in order (composio default, model preference, directory fetch, the PR port, deletion locks, attach-only).
- The dev runs the packaged exe himself; the plan's runtime verification (no cua-driver process in Task Manager, "This computer" shows unavailable, the `[mod]` line in `server.log`, a Local VM container bot's desktop still boots) is his to observe.

Breaking Changes:

- Behavior: agents can no longer control the host computer ("This computer") from this app; the panel reports it unavailable (intended).
- None for IPC shapes: `registerCuaIpc` handlers stay registered and answer with the unavailable state.
