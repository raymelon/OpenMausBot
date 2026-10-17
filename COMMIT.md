feat: Make auto-update inert in the desktop updater (mod patch 1)

Summary

- Collapse `startUpdater()` in `electron/updater.mjs` to an inert stub: no update check, no download, no install, no timers
- Log one line to `updater.log` when the updater starts: `[mod] auto-update disabled; no update checks will run`
- Keep `handOffDownloadedPackage` and `registerUpdaterIpc` (the IPC handlers become no-ops because the coordinator stays null)
- Drop the now-unreachable imports and locals so `oxlint --deny-warnings` stays clean
- Rewrite the `startUpdater` cases in `electron/updater.test.mjs` to assert the inert behavior

Problem:

OpenMausBot auto-updates itself from the upstream GitHub releases. On a modded build every automatic update would overwrite all nine planned source patches (updater, analytics, cua driver, composio default, model preference, directory fetch, cua backends). The first patch of the nine must therefore land before any other patch: auto-update is made inert so nothing on disk can ever replace the mods. The person affected is the dev, who installs new versions manually.

Solution:

Replaced the body of `startUpdater()` with the inert stub specified by the workbench plan (`agent-workbench/2026-10-17-1645-openmausbot-mod-7-patches-plan.md`, Patch 1): it nulls the coordinator, sets the state to idle, and writes the [mod] log line through the existing `updaterLogger()`. The vendored `electron-updater.cjs` bundle and `resources/app-update.yml` are left in place — they are never loaded now, so removing them would be churn with no behavior change. Route the test suite away from the old auto-download/auto-install assertions.

Details (Detailed Breakdown)

Big Picture Solution:

This is patch 1 of the 9-patch mod branch `mod/v0.1.114-9-patches`, cut from tag `v0.1.114`. It is applied first because an update landing later would overwrite every other patch. With the updater inert, `latest.yml` feeds are never fetched and `app-update.yml` is never read; the Settings update banner stays idle; the UI's check-now/install buttons call into registered IPC handlers whose coordinator is always null, so they are no-ops. The trade-off accepted (per the plan's side-effects note): the app never updates itself again — new versions come from manual installs.

Key Context & Pivotal Moments:

- The plan quotes were verified against the working tree before editing: `startUpdater()` at v0.1.114 matched the quoted lines exactly, so the replacement could be applied literally.
- Lint (`oxlint --deny-warnings`) surfaced the orphaned imports after the body was replaced (`HAND_OFF_PACKAGE_TYPES`, `linuxPackageType`, `createUpdaterCoordinator`, `createRequire`, `autoUpdater`, `HAND_OFF_TYPES`, `existsSync`, `readFileSync`). They were removed as part of this patch; `updaterLogger`, `handOffDownloadedPackage`, and `registerUpdaterIpc` stay.
- The rewritten tests kept each case's identity (packaged platform loop, sign-in restore, no update news, reopened window) and only changed what they assert: inert behavior — coordinator null, state idle, no timers, `autoUpdater` never touched.

Specific Changes and Rationale:

1. **electron/updater.mjs — `startUpdater()`**:
   - How: body replaced with the inert stub plus the `[mod]` log line wrapped in try/catch.
   - Why: the plan's exact replacement; makes auto-update unreachable in every packaged build.
2. **electron/updater.mjs — unused imports/locals**:
   - How: dropped `HAND_OFF_PACKAGE_TYPES`, `linuxPackageType`, `createUpdaterCoordinator`, `createRequire`, `autoUpdater`, `HAND_OFF_TYPES`, `existsSync`, `readFileSync`.
   - Why: `oxlint` no-unused-vars is deny-warnings; nothing references them after the stub.
3. **electron/updater.test.mjs — five `startUpdater` cases rewritten**:
   - How: each case keeps its setup but now asserts `checkForUpdates`/`downloadUpdate` are never called, the scheduler never fires (`vi.getTimerCount()` 0 / never advanced), the delivered state is `{ status: "idle" }`, and every state broadcast the page receives has `status === "idle"`.
   - Why: the old assertions asserted the removed behavior (auto-install flags, check/download timers, download progress routes).

Testing Notes (Executed):

- `pnpm typecheck` — passed.
- `pnpm lint` (`oxlint --deny-warnings .`) — passed after the import cleanup.
- `pnpm exec vitest run electron/updater.test.mjs electron/updater-handoff.electron.test.mjs` — passed (8 passed, 1 skipped).
- `node --test electron/updater-coordinator.node-test.mjs` — passed (all subtests green).
- `node --test electron/vendor-updater.node-test.mjs` — 2 failures in the vendored AppImage installer mechanics (`spawnSync mv ENOENT`), environmental: the AppImage install path spawns Unix `mv`, which does not exist on this Windows machine. The file imports only `patch-appimage-updater.mjs` and `data-dir-lease.mjs`, nothing touched by this patch, and `updater-coordinator.node-test.mjs`/`updater.test.mjs` stay green.

Future Plans:

- Patches 2-9 of the plan follow in order (analytics, cua host driver, composio default, model preference, directory fetch, cua Spaces port, deletion locks, attach-only).
- Verification of the packaged exe (the plan's "wait past the 15 s first-check window" check) is the dev's to run; the code path is exercised here only through unit tests.

Breaking Changes:

- Behavior: the desktop app never updates itself again (intended). The Settings "check for updates" and "install" buttons become no-ops instead of erroring.
- None for external APIs or wire types.
