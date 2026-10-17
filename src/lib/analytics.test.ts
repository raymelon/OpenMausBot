import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { analyticsEnabled, optAction, setAnalyticsEnabled } from "./analytics";

// `loads` counts evaluations of posthog-js (an opted-out session must leave it at 0); `calls` is what would reach PostHog.
const ph = vi.hoisted(() => {
  const ph = {
    loads: 0,
    fail: false,
    initThrows: false,
    storedOptOut: false,
    calls: [] as string[],
    options: [] as Record<string, unknown>[],
    registered: [] as Record<string, unknown>[],
    unregistered: [] as string[],
    optIns: [] as unknown[],
    module: () => {
      if (ph.fail) throw new Error("chunk failed to load");
      ph.loads += 1;
      let optedOut = ph.storedOptOut;
      return {
        default: {
          init: (_token: string, options: Record<string, unknown>) => {
            if (ph.initThrows) throw new Error("init failed");
            ph.calls.push("init");
            ph.options.push(options);
          },
          has_opted_out_capturing: () => optedOut,
          opt_in_capturing: (options?: unknown) => {
            optedOut = false;
            ph.calls.push("opt_in_capturing");
            ph.optIns.push(options);
          },
          opt_out_capturing: () => {
            optedOut = true;
            ph.calls.push("opt_out_capturing");
          },
          register: (properties: Record<string, unknown>) => { ph.calls.push("register"); ph.registered.push(properties); },
          unregister: (key: string) => void ph.unregistered.push(key),
          capture: (event: string) => void ph.calls.push(`capture ${event}`),
          identify: (id: string) => void ph.calls.push(`identify ${id}`),
        },
      };
    },
  };
  return ph;
});
vi.mock("posthog-js", () => ph.module());

// The suite runs on the node environment, which has no localStorage.
const store = new Map<string, string>();
const baseStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
vi.stubGlobal("localStorage", baseStorage);

beforeEach(() => {
  store.clear();
  ph.loads = 0;
  ph.fail = false;
  ph.initThrows = false;
  ph.storedOptOut = false;
  ph.calls = [];
  ph.options = [];
  ph.registered = [];
  ph.unregistered = [];
  ph.optIns = [];
});
// Restored in afterEach: an inline restore would be skipped when an assertion fails mid-test.
afterEach(() => vi.stubGlobal("localStorage", baseStorage));

// resetModules keeps the mocked posthog-js cached, so it is registered again and `loads` counts this graph only.
async function freshAnalytics() {
  vi.resetModules();
  vi.doMock("posthog-js", () => ph.module());
  return import("./analytics");
}

describe("optAction", () => {
  it("initialises on the first opt-in of a session that started off", () => {
    expect(optAction(true, false)).toBe("init");
  });

  it("opts a running client back in rather than initialising twice", () => {
    expect(optAction(true, true)).toBe("opt-in");
  });

  it("stops a running client without waiting for a restart", () => {
    expect(optAction(false, true)).toBe("opt-out");
  });

  it("does nothing when there is no client to stop", () => {
    expect(optAction(false, false)).toBe("none");
  });
});

describe("analyticsEnabled under the mod", () => {
  it("is hardcoded false on a fresh install", () => {
    expect(analyticsEnabled()).toBe(false);
  });

  it("stays false after an opt-out and even after an opt-in", () => {
    setAnalyticsEnabled(false);
    expect(analyticsEnabled()).toBe(false);
    setAnalyticsEnabled(true);
    expect(analyticsEnabled()).toBe(false);
  });

  it("stays false when storage is unusable (treated as a fresh install)", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    });
    try {
      expect(analyticsEnabled()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      vi.stubGlobal("localStorage", baseStorage);
    }
  });

  it("writes the [mod] marker to the console exactly once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const fresh = await freshAnalytics();
      fresh.analyticsEnabled();
      fresh.analyticsEnabled();
      fresh.analyticsEnabled();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith("[mod] PostHog analytics disabled by mod");
    } finally {
      warn.mockRestore();
    }
  });
});

describe("initAnalytics under the mod", () => {
  it("never loads posthog-js, whatever the page writes or wants", async () => {
    const fresh = await freshAnalytics();
    fresh.setAnalyticsEnabled(true);
    await fresh.initAnalytics();
    fresh.track("onboarding_step");
    fresh.identifyEmail("someone@example.com");

    expect(ph.loads).toBe(0);
    expect(ph.calls).toEqual([]);
    expect(ph.registered).toEqual([]);
    expect(ph.unregistered).toEqual([]);
  });

  it("leaves the install marker unwritten", async () => {
    const fresh = await freshAnalytics();
    await fresh.initAnalytics();
    expect(store.get("omb-installed")).toBeUndefined();
  });

  it("is invariant to the desktop switch and the stored opt-out state", async () => {
    store.set("omb-analytics-opt-out", "1");
    const optedOut = await freshAnalytics();
    expect(optedOut.analyticsEnabled()).toBe(false);
    await optedOut.initAnalytics();
    expect(ph.loads).toBe(0);
  });
});
