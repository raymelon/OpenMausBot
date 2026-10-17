import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The host cua driver's start is wired inline in main.mjs (there is no module
// boundary to import), so the mod's inert assignment is asserted at the source
// level the same way electron/updater.test.mjs asserts the updater wiring.
function mainSource() {
  return readFileSync(new URL("./main.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
}

describe("the host cua driver's startup wiring in main.mjs (mod patch 3)", () => {
  it("assigns cuaReady the inert unavailable promise with its [mod] marker in server.log", () => {
    const source = mainSource();
    expect(source.includes('slog("[mod] host cua driver disabled; startCua() not called");'),
      "the [mod] marker must reach server.log through slog()").toBe(true);
    expect(source.includes('cuaReady = Promise.resolve({ mode: "unavailable", reason: "mod: host cua driver disabled" });'),
      "cuaReady must resolve to the unavailable descriptor without starting the driver").toBe(true);
  });

  it("never calls startCua from main.mjs", () => {
    const source = mainSource();
    const mentions = source.split("startCua").length - 1;
    expect(mentions, "startCua may appear only inside the [mod] log message").toBe(1);
  });
});
