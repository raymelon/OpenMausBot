feat: Hardcode PostHog analytics off in the desktop analytics module (mod patch 2)

Summary

- Hardcode `analyticsEnabled()` to `false` in `src/lib/analytics.ts`: PostHog never initializes and nothing captures
- Log the once-guarded `[mod] PostHog analytics disabled by mod` marker to the renderer console, and one `[mod]` line into `server.log` from the desktop main process so the disable is visible in a real log file
- Drop the now-write-only `choice` session override from `setAnalyticsEnabled()`
- Rewrite `src/lib/analytics.test.ts` to assert the hardcoded-off behavior, including that `posthog-js` never loads and the `[mod]` warn fires exactly once

Problem:

OpenMausBot sends anonymous product analytics to PostHog's US cloud, and a user opt-out only changes a stored default. On this dev's machine every PostHog request is unwanted, and each opt-out is too easy to lose (any "turn it back on" click re-arms tracking). The person affected is the dev, whose desktop installs PostHog's request engine (about 240 kB on demand) and can phone home from the renderer.

Solution:

Replaced `analyticsEnabled()` with the hardcoded `return false` stub specified by the workbench plan (`agent-workbench/2026-10-17-1645-openmausbot-mod-7-patches-plan.md`, Patch 2). With the gate always false, `initAnalytics()` never imports `posthog-js` and no request ever leaves the machine; `setAnalyticsEnabled(true)` cannot turn tracking back on for the session. The `[mod]` marker goes to the DevTools console (the renderer module has no log file) and, so the disable is visible in a real log file, the desktop main process writes `[mod] PostHog analytics off, hardcoded (mod patch 2)` into `server.log` through the existing `slog()`.

Details (Detailed Breakdown)

Big Picture Solution:

This is patch 2 of the 9-patch mod branch `mod/v0.1.114-9-patches`, cut from tag `v0.1.114`, applied right after the auto-update overflow patch (patch 1) so the mods on disk stay in place. With `analyticsEnabled()` hardcoded false, `whenReady()` at the file's bottom never forwards `track`/`identifyEmail` to a client (the client is never created), and the stored opt-out key, the desktop switch value and the session `choice` override all become moot - the gate outranks all of them by construction. The trade-off accepted (per the plan's side-effects note): the Settings toggle for usage analytics becomes decorative, and `setAnalyticsEnabled()` keeps writing its stored value/prefs that nothing reads back into an enabled client; `identifyEmail` gating keeps working (the email gate UI is a separate function and sends nothing without a client).

Key Context & Pivotal Moments:

- The plan's quoted block for `analyticsEnabled()` (claimed from lines 28-37 at `v0.1.114`) was verified against the working tree before editing; it matched exactly, so the literal replacement applied cleanly.
- First realization: the plan's log line for patch 2 (`console.warn("[mod] PostHog analytics disabled by mod")`) only reaches the renderer's DevTools console, which is not a file - and the dev's standing rule (verbatim, applies to every patch) is: "every patch should have logging so when we check logs, we can easily see that it's our fork's doing".
- Pivot: the renderer module has no log-file sink (the desktop bridge exposes no logging channel and analytics.ts is never imported by any server module), so instead of inventing renderer-to-file plumbing (an IPC channel or a server route) the smallest edit is one line in the desktop main process that lands in `server.log` through the existing `slog()`, next to the plan's renderer console.warn. Both markers carry the `[mod]` prefix.
- Typecheck caught what lint would not: with `analyticsEnabled()` hardcoded false, the `choice` variable became write-only (assigned by `setAnalyticsEnabled()`, read only by the old gate body), so `tsc` flagged it and the module-level `choice` override was deleted along with its assignment; the test file's now-unused `initAnalytics` import was dropped the same way.

Specific Changes and Rationale:

1. **src/lib/analytics.ts - `analyticsEnabled()`**:
   - How: body replaced with the hardcoded `return false` stub; a module-level `modLogged` flag guards a one-time `console.warn("[mod] PostHog analytics disabled by mod")`.
   - Why: the plan's exact replacement, plus the once-guarded renderer marker it specifies.
2. **src/lib/analytics.ts - session `choice` override removed**:
   - How: deleted the `let choice` declaration and the `choice = enabled` assignment in `setAnalyticsEnabled()`.
   - Why: nothing reads `choice` anymore after the gate hardcode; `tsc` fails on a write-only binding (TS6133), and keeping it would be dead state.
3. **src/lib/analytics.ts - unused imports dropped (none)**:
   - How: `OPT_OUT_KEY`, `desktopSwitch` and the rest stay - `setAnalyticsEnabled()`, `analyticsChoiceKnown()` and `keepStoredOptOut()` still reference them, all of which run on toggle/GUI paths, so the delete was only of `choice` itself.
   - Why: confirmers that the rest of the module still compiles untouched.
4. **electron/main.mjs - one `slog()` line, module scope**:
   - How: right after `slog()`'s definition, added `slog("[mod] PostHog analytics off, hardcoded (mod patch 2)")` with a comment explaining why the renderer-side marker cannot reach a file.
   - Why: the dev's rule that every patch's logging must be visible in a log file; `server.log` in the desktop's log dir is the sink the server child's stdout/stderr already pipes into, `slog()` creates the file on demand, and module scope runs exactly once per launch.
5. **src/lib/analytics.test.ts - rewritten**:
   - How: kept the `optAction` cases and the `initAnalytics while opted out` case (both still valid), replaced the "the stored choice" block with an "analyticsEnabled under the mod" block (always false on a fresh install, after an opt-out and even after an opt-in, regardless of unusable storage, `[mod]` warn exactly once) and the "loading the client" block with an "initAnalytics under the mod" block asserting `posthog-js` never loads (`ph.loads` 0), no calls are made, the install marker stays unwritten, and the desktop switch's stale state cannot matter. `appVersion`'s import (only used by the removed client-init cases) was dropped.
   - Why: the old client-loading cases depended on `analyticsEnabled()` defaulting to true (a fresh install loads PostHog); every one of them would fail against the hardcoded false.

Testing Notes (Executed):

- `pnpm exec vitest run src/lib/analytics.test.ts` - passed (11 tests).
- `pnpm exec vitest run src/lib/analytics.test.ts src/lib/analytics-allowlist.test.ts src/components/ApiKeys.analytics.test.ts electron/updater.test.mjs` - passed (35 tests); the updater cases re-confirm patch 1 stays inert.
- `pnpm exec vitest run src/lib/analytics.wire.test.ts` - fails to even collect ("Cannot bundle built-in module \"node:sqlite\""); verified pre-existing and environmental by re-running with all patch-2 changes stashed, which produced the identical failure. `node:sqlite` requires Node >= 24 while this machine runs 22.19.0. Not related to this patch.
- `pnpm typecheck` - passed after the `choice` removal and the unused import drop.
- `pnpm lint` (`oxlint --deny-warnings .`) - clean.

Future Plans:

- Patches 3-9 of the plan follow in order (cua host driver, composio default, model preference, directory fetch, the PR port, deletion locks, attach-only).
- The dev runs the packaged exe himself; the plan's DevTools-verification checklist (no `us.i.posthog.com` calls, the toggle does nothing, the `[mod]` warning appears once) is his to observe.

Breaking Changes:

- Behavior: the Settings "usage analytics" toggle no longer has any effect, and PostHog is never loaded again (intended).
- The stored opt-out key (`omb-analytics-opt-out`) is still written by `setAnalyticsEnabled()` but the gate ignores it entirely.
- None for wire types or APIs.
