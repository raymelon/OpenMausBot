feat: Port upstream PR 2350 as the cua-Spaces Local VM backend (mod patch 7)

Summary

- Hand-port the upstream "feat(local-vm): opt-in Cua Spaces backend for Local VMs" PR onto this fork's v0.1.114 base: 17 new files (the cua-spaces adapter, the backend dispatcher, the route, ownership receipts, the MCP bridge, tests, docs) and the PR's edits across 34 tracked files
- Finish the two interrupted runs' port: the remaining server/index.ts hunks (backend-agnostic localVm* wrappers, startup Space discovery, per-bot delete cleanup, plus the local-computer/bot-patch/config-PATCH routes' vmOs handling, attachment staging and fence changes), hand-adapted where this base's layout differs (Local VM routes live in server/routes/computers.ts and bot-patch.ts here, not inline in index.ts as in the PR's base)
- Behavior stays opt-in and identical to stock v0.1.114 with default config (`localVm.backend` unset means the container backend); "cua-spaces" turns the new backend on through the user's own cua CLI (>= 0.2.0, never bundled)
- Keep the fork's [mod] marker so the logs show this is ours: "[mod] Local VM backend is cua-spaces (fork port of milind-soni/OpenMausBot#2350)" in server/local-vm-backend.ts - once-guarded, reaches the server console in dev and server.log in the packaged desktop
- Adjust the ported tests where v0.1.114 shapes or this machine required it (readiness/stop-reason/index/system-prompt/UI tests), and repair ellipsis characters lost in an earlier interrupted run

Problem:

Local VM bots could only run on a container image OpenMausBot builds itself, but the dev runs a cua Space and wants bots to work on that machine without OMB ever building or managing a second desktop. Upstream PR 2350 adds exactly this as an opt-in backend, but it was written against a main ~3,700 files newer than v0.1.114, so it could not be merged or rebased onto the mod branch - and the two earlier port runs were interrupted, leaving server/index.ts half-portable with hunks at 9,867/9,891 still pending.

Solution:

Port the PR by hand, dependency-first, re-anchoring every hunk onto v0.1.114 code and re-diagnosing the cut-off server/index.ts hunks (63 total; the remaining ~34 applied in this run), then trivially moving the route-side hunks into server/routes/computers.ts, bot-patch.ts and routes/config.ts where this base keeps them. The patch's own test set runs green, the [mod] marker marks every cua-spaces activation in the log, and pr2350.diff is deleted (never committed).

Details (Detailed Breakdown)

Big Picture Solution:

This gives OpenMausBot a second Local VM backend: behind `localVm.backend: "cua-spaces"` the server talks to the user's installed cua CLI for inventory, lifecycle (create/start/stop, never delete after patch 8), exec, screenshots, staged attachments, one-hour viewer links, and scopes the agent's computer tools to one Space through the bundled cua-spaces-mcp proxy - while every caller (turn mounting, idle timers, inventory, routes) keeps working through the backend-agnostic localVm* wrappers in server/local-vm-backend.ts. The hand-port was chosen over a cherry-pick precisely because of the 3,700-file base drift; the trade-off is that each hunk was re-anchored by reading this base's code and the PR diff together, and route-shaped hunks needed structural adaptation. This is the plan's patch 7 on the mod branch (patches 1-6 already committed); patches 8-9 follow and build on these files.

Key Context & Pivotal Moments:

- The interrupted runs had left server/index.ts with 10 clean hunks plus some hand-ports; the cut-off run was inspecting hunks at 9867/9891 (the per-bot create-count route) and the two earlier failures looked like drift. Enumerating all 63 PR hunks and needle-checking each against the current tree showed exactly what was still unapplied - most of them routes and the config PATCH fence.
- The Local VM routes are inline in index.ts in the PR's base but live in server/routes/computers.ts in v0.1.114 - so hunks 52-59 were hand-ported there with injected deps (sharedLocalVmTarget, cuaSpaceFor, localVmStatusPayload, clearLocalVmSpaceIdleStop), and the bot-patch vmOs hunks moved into server/routes/bot-patch.ts, not index.ts.
- localVmInventoryPayload had been half-ported (it returned a `backend` field that was never defined) - fixing it exposed the wider unported route surface.
- The PR never touches the desktopViewer status callback in server/index.ts (verified against the diff) - the desktop viewer keeps probing the container backend, and Cua Spaces desktops open through the PR's own viewer-link route instead.
- A computer-vs-machine discovery: the machine has a Python-installed cua.exe on PATH, which shadowed `findCuaCli`'s simulated install; the test now pins PATH so it exercises the post-launch install scan on any machine.
- The earlier interrupted run had corrupted the ellipsis characters in ComputerPanel.simple.test.ts (U+FFFD mojibake in "Starting Space..." and a comment) - repaired to the PR's own text, which was the direct cause of the two failing macos start-deadline tests.

Specific Changes and Rationale:

1. **New backend files (17 ported as-is, tests adapted)**:
   - server/local-vm-backend.ts: the shared wrapper (status/action/frame/screenshot/exec/mcp/setupCommands/wake/attachable) dispatching on `target.space`; carries the [mod] once-guarded console line so a cua-spaces activation always names the fork in the logs.
   - server/cua-spaces-computer.ts (764 lines), server/cua-space-ownership.ts (create-time receipts under DATA_DIR/cua-space-ownership/), server/cua-spaces-mcp.ts (stdio bridge into `cua mcp --sandbox local:<name> --permissions computer:all`), server/routes/cua-spaces.ts (availability GET + loopback-only viewer-link POST), server/testing/fake-cua-cli.ts, docs/cua-spaces.md, docs/verification/cua-spaces.md.
   - Their tests: server/cua-spaces-{computer,api,idle}.test.ts, cua-space-ownership.test.ts, src/lib/local-vm-{workspace,readiness}.test.ts, src/components/LocalComputerSection.cua.test.ts.

2. **server/index.ts (PR hunks hand-anchored onto v0.1.114)**:
   - Import block: VmOs type, cua-spaces imports, localVm* wrapper imports, clearLocalVmSpaceIdleStop, createLocalVmIdleTimer/restoreLocalVmIdleTargets, ExistingPerBotLocalVm, createCuaSpacesRoutes.
   - Target plumbing: cuaSpaceFor/localVmBackendTarget/sharedLocalVmTarget/poolSeatTarget; per-bot/pool/thread/status resolvers all route through the backend; pool keys keep their bot/workspace suffix when a Space target names a container identity.
   - Idle/startup: the idle timer becomes createLocalVmIdleTimer (stop-only on both backends); startup runs a Cua discovery block (backend-aware) before the container discovery block (skipped on cua-spaces) and restoreLocalVmIdleTargets restarts idle timers for surviving desktops; bot renames relabel per-bot Spaces through store.onChange.
   - Turns: claimAutoLocalVm returns LocalVmStatus; lazy claims probe localVmStatus and refuse a deleted unmanaged Space even when unattended; readiness waits LOCAL_VM_MACOS_BOOT_WAIT_MS (5 min) for macOS Spaces; per-bot counts use existingPerBotLocalVmCount() (null = refuse a create rather than guess).
   - Deletion: deleteBotWithLifecycle claims the container target plus both possible OS Space targets, refuses an unmanaged container, preflights owned Space removal through Cua availability, and removing desktops goes through localVmAction("remove", ...) with the Space idle-stop receipt cleared.
   - Payload/routes: localVmStatusPayload split out of localVmPayload; the internal attach-file route stages one file into a Space via stageCuaSpaceFile and fixes the 404 message per backend; bot-level resolveComputerPromptKind gains vmSpaceOs so prompts name the Space's OS.
   - ROUTES.push(createCuaSpacesRoutes(...)) registers the new route.

3. **server/routes/computers.ts (route hunks relocated)**:
   - The shared lifecycle route, both screenshot routes and the per-bot route now act on backend-mapped targets through localVmAction/localVmScreenshot/localVmStatus, report through localVmStatusPayload, clear Space idle-stop receipts on run/start/stop/remove, forget seen keys on Space removal, gate per-bot creates on the inspected count (null refusal), and accept the new `os: linux|macos` body for per-bot Space removal in Cua Spaces mode.
   - The phone-join route refuses non-container backends with its own 409 message: Phone control is not available for Cua Spaces.
   - ComputerRouteDeps: existingPerBotLocalVmCount() -> number|null; new sharedLocalVmTarget/cuaSpaceFor/clearLocalVmSpaceIdleStop/localVmStatusPayload deps injected from index.ts (this is where the route hunks work in this base's layout).

4. **server/routes/bot-patch.ts (PR index.ts hunks moved)**:
   - PATCH /api/bots/:id accepts vmOs (null | linux | macos, 409 for macOS without Apple silicon, choose refusals while the bot's turns/Spaces are busy), sets patch.vmOs for store sanitize, and the post-await re-check refuses a changed vmOs while the bot's Spaces are busy or the browser holds control.

5. **server/routes/config.ts (config PATCH fence)**:
   - backend/spacesOs changes share the mode-change fence (changingLocalVmTargets), with the new 409 message for non-mode switches, the "open Cua Spaces and delete every per-bot VM" wording on the cua-spaces path, an availability pre-check when switching to cua-spaces, and an Apple-silicon check for spacesOs: macos.

6. **Neighbor files with wiring edits**:
   - server/container-computer.ts: LocalVmTarget.space?: { name; os; title? }, backend: "container" on statuses, ContainerExecRunner -> ExecRunner rename plus exports (checkedExecSeconds, LocalVmMcpLaunch, wholeScreenshot, clipExecOutput) for the adapter.
   - server/config.ts: localVmConfigSchema gains backend/spacesOs enums + localVmBackend/localVmSpacesOs helpers; server/env-path.ts adds %LOCALAPPDATA%\Programs\cua\bin; scripts/bundle-server.mjs spawns the cua-spaces-mcp proxy; server/proxy-paths.ts registers it.
   - shared/wire.ts: VmOs type + vmOs on WireBot; server/store.ts deletes invalid vmOs in store migration; server/admin-activity.ts audits vmOs; server/local-vm-inventory.ts / local-vm-stop-reason.ts gain backend-aware timers, restoreLocalVmIdleTargets and the Space stop reason; shared/tool-surface.ts adds the computer_* tool names; server/system-prompt.ts gains space-linux/space-macos prompt kinds.
   - src/state/{store.tsx, bot-patch-queue.ts, config-status.ts}, src/components/bot-settings/*, LocalComputerSection.tsx, ComputerPanel.tsx, src/locales/en.json (all of the cua-spaces panel/ui keys) carry the UI side.
   - tests adjusted for v0.1.114 shapes: server/index.test.ts, server/system-prompt.test.ts, server/local-vm-stop-reason.test.ts, src/components/ComputerPanel.simple.test.ts, src/components/LocalComputerSection.test.ts, src/components/bot-settings/AccessSection.test.ts, electron/desktop-viewer.node-test.mjs and desktop-viewer.cjs.

7. **Test repairs needed by this port**:
   - ComputerPanel.simple.test.ts: restore the ellipsis characters an earlier interrupted run had corrupted (U+FFFD "Starting Space\u2026"/"Creating Space\u2026" and a comment), which made the macos start-deadline assertions unsatisfiable.
   - server/cua-spaces-computer.test.ts "finds Cua installed after launch on Windows": pin PATH inside the test so a CLI already present on this machine's PATH (a Python-installed cua.exe) cannot shadow the simulated post-launch install; intent unchanged.

Testing Notes (Executed):

- pnpm typecheck: green (tsc -b && tsc -p tsconfig.server.json; Node 22.19.0 vs engines >= 24 is the known prerequisite gap - the plan says to flag it, not change it).
- pnpm lint (oxlint --deny-warnings .): green.
- pnpm i18n:check: green (12 languages, catalogs valid).
- vitest run over the affected set: cua-space-ownership, cua-spaces-api, cua-spaces-computer, cua-spaces-idle, local-vm-stop-reason, system-prompt, container-computer, LocalComputerSection(.cua), LocalComputerSection.test, ComputerPanel.simple, bot-settings/AccessSection, useBotSettingsDerived, local-vm-readiness, local-vm-workspace, bot-patch-queue, store - all green (348/348 plus store/derived batches).
- node --test electron/desktop-viewer.node-test.mjs: 6/6 green.
- pnpm vitest run server/index.test.ts: 294 passed, 1 skipped, 3 failed - all three are composio OAuth/mounting cases and were re-verified to fail identically on the pre-patch-7 tree (git stash cycle), so they are pre-existing fallout for a later patch, not this one.
- Not executed (needs the app or a cua CLI): live verification of a Space-backed bot; the plan's own verification section (set localVm.backend = cua-spaces, confirm inventory + wake + idle stop via `cua`) is still to run against the real app.

Future Plans:

- Patch 8 (nothing may delete a Local VM container or Space) and patch 9 (attach-only to the dev's manually created Space, localVm.spacesName) build directly on these files, per the workbench plan.
- The three composio failures in index.test.ts belong to patch 4's connected-apps default and need their assertions updated there.

Breaking Changes:

None. With default config (`localVm.backend` unset) the server behaves exactly like v0.1.114; the GET/local-computer payload shape itself changed (new backend key; commands still empty for Spaces), which new UI consumes.
