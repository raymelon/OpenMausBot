# feat: Stop preparing and bundling the Windows cua-driver exe (mod patch 10)

Summary

- Delete the four Windows cua packaging scripts: `scripts/prepare-cua-win.mjs`, `scripts/cua-windows-background.mjs`, `scripts/cua-windows-background.test.mjs` and `scripts/smoke-cua-win-embedded.mjs`
- Drop the `build:cua:win` and `smoke:cua-win` entries from `package.json`; `package:win` goes straight to `electron-builder --win` after `package:prepare`
- Remove the `win.extraResources` block in `electron-builder.yml` that shipped `dist-native/cua-win32-x64/cua-driver.exe`, `cua-driver-background.exe` and `cua-sdk`; the cloudflared, browser and duckdb entries and the mac/linux cua blocks stay untouched
- Keep the `@trycua/cua-driver` dependency and `electron/cua.mjs` untouched, so the host-driver lookup paths and the embedded node import still resolve on Windows as before
- No docs edited; `docs/verification/local-computer-launch.md` still names the deleted `scripts/cua-windows-background.test.mjs` and is left for a later pass

Problem: The Windows packaging pipeline staged and shipped the embedded cua driver binaries - `cua-driver.exe`, its background launcher and `cua-sdk` - as `win.extraResources`, with `package:win` building them through `build:cua:win` and a smoke test (`smoke:cua-win`) locking the whole path in. The mod's patch 10 drops that embedded bundle from the Windows installer, so the prepare steps, the background launcher staging and their test only served the bundling being removed.

Solution: Delete the four scripts, unhook `package:win` from `build:cua:win`, and drop the `win.extraResources` cua block in `electron-builder.yml`, keeping the `@trycua/cua-driver` dependency, `electron/cua.mjs` and every other `extraResources` entry as they are.

Details

See COMMIT.md for more.
