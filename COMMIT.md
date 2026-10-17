# feat: Refuse every Cua Space deletion path so nothing can delete a Space (mod patch 8)

Summary

- Refuse the `remove` action unconditionally in `cuaSpaceAction` with the plan's `[mod]` log line and a 409, ahead of the status probe, the daemon gate and the old managed/unmanaged branches
- Delete the owned-Space preflight in `deleteBotWithLifecycle` and replace its Local VM cleanup loop with the plan's four record-keeping lines, so deleting a bot keeps its desktop, its files and its ownership receipts
- Drop the now-unreachable dead remove branch, its `removeStep` helper and the unused `forgetCuaSpaceOwnership` and `removeDirectory` usages
- Rewrite the plan's named tests in `cua-spaces-computer.test.ts` and `cua-spaces-api.test.ts` to assert the refusal, the kept Spaces and the kept receipts; also assert bot deletion keeps a managed per-bot container workspace in `index.test.ts`
- The pre-existing three composio cases in `index.test.ts` remain the only failures there; the updated space tests fail when the patch is reverted

Problem: The dev's Local VM route is a manually created cua Space, but the patched PR's `remove` path (both UI routes and bot deletion) deletes the Space through `cua sb rm --force` and `cua spaces rm`, so the bot or a stray Remove click could destroy the very Space patch 9 will attach to and everything in it.

Solution: Make Space removal impossible from OpenMausBot: `cuaSpaceAction` throws a 409 with the mod's message before any probe, and bot deletion keeps the desktop and its files on disk instead of removing them.

Details

See COMMIT.md for more.
