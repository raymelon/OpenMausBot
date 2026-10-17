# feat: Attach OMB to a manually created Space by name, attach-only (mod patch 9)

Summary

- Add the `localVm.spacesName` config key (schema, `AppConfig` and the `localVmSpacesName` helper) in `server/config.ts`, and surface it in the config status payload so it round-trips GET/PATCH
- Replace the shared target's derived Space name with the configured one in `cuaSpaceFor`, carrying `attach: true` and no title, so nothing ever renames the user's Space (`cuaSpaceRetitle` no-ops without a title)
- Adopt the configured Space in `cuaSpaceStatus` on first sight with the existing bare `{ name }` receipt and the plan's `[mod]` log line; a missing configured Space reports "The configured Cua Space does not exist; create it in Cua with this exact name" with `create_supported` false, so no auto-wake or Create path can build it
- Fence name changes like a mode change in the config PATCH route (`server/routes/config.ts`, where this base keeps the PR's fence), folded into `changingLocalVmTargets`
- Add the plan's test cases to `cua-spaces-computer.test.ts` and `cua-spaces-api.test.ts`; they fail when the patch is reverted, and the pre-existing three composio cases in `index.test.ts` remain the only failures there

Problem: The dev creates one cua Space by hand for OpenMausBot's use, but the patched PR derives the Space name from bot/seat labels and creates it itself, and a dev-owned Space without a receipt reports "not by this OpenMausBot" so every lifecycle action refuses it.

Solution: Let config name the Space to attach to: the shared target uses `localVm.spacesName` with `attach: true`, the node adopts it on first sight with a bare receipt, and every create/rename/delete path is closed for it — attach-only, aided by patch 8's removal lock.

Details

See COMMIT.md for more.
