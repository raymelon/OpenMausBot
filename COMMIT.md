feat: Stop preferring free OpenCode/Zen models (mod patch 5)

Summary

- Replace `preferredOpenCodeModel()` in `server/drivers/acp/opencode-go.ts` with the workbench plan's Patch 5 replacement: keep the CLI's own pick when offered, else the first offered id - no free-model preference left
- Log the once-guarded `[mod] free-model preference removed; OpenCode model choice follows the CLI/session` marker; in the packaged desktop it reaches `server.log` through the server child output stream
- Keep `isFreeOpenCodeModel()` and the `models --verbose` parse machinery untouched exactly as the plan specifies
- Rewrite the free-preference assertions in `server/drivers/acp/opencode-go.test.ts` to the new pass-through behavior (all verified to fail when the source change is reverted)

Problem: `preferredOpenCodeModel()` overrode the OpenCode CLI's own model choice with a free-tier model whenever one was offered, so bots on full API keys were silently pinned to free models and never ran the model the CLI or the user picked
Solution: Apply the plan exact pass-through pick with the `[mod]` one-time log line, and update every test in the OpenCode driver's test file that asserted the old free-preference behavior

Details

See COMMIT.md for more.
