import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSettingsSaver, loadSettings } from "./settings";
import { createTimeControls, formatDatetimeLocal } from "./time-controls";
import { parseDatetimeLocal } from "./ui";

class FakeDocument extends EventTarget {
  getElementById() { return null; }
}

class FakeInput extends EventTarget {
  value = "";
}

const HOUR_MS = 60 * 60 * 1000;

beforeEach(() => {
  // A zone with daylight saving time, so the repeated hour exists.
  vi.stubEnv("TZ", "America/Los_Angeles");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-29T19:00:00Z"));
  vi.stubGlobal("document", new FakeDocument());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Time controls wired the way the app wires them: one authoritative instant. */
function createWiredControls(start: Date) {
  const input = new FakeInput();
  input.value = formatDatetimeLocal(start);
  const state = { current: start };
  const controls = createTimeControls({
    datetimeInput: input as unknown as HTMLInputElement,
    getCurrentDate: () => state.current,
    onTimeChange: (date) => { state.current = date; },
  });
  controls.setupEventListeners();
  return { input, state, controls };
}

describe("formatDatetimeLocal", () => {
  it("zero-pads years below 1000 to the four digits datetime-local requires", () => {
    expect(formatDatetimeLocal(new Date(2026, 5, 15, 12, 0, 7))).toBe("2026-06-15T12:00:07");
    const year500 = new Date(2000, 5, 15, 12, 0, 0);
    year500.setFullYear(500);
    expect(formatDatetimeLocal(year500)).toBe("0500-06-15T12:00:00");
    const year50 = new Date(2000, 5, 15, 12, 0, 0);
    year50.setFullYear(50);
    expect(formatDatetimeLocal(year50, false)).toBe("0050-06-15T12:00");
  });

  it("gives an empty value for years the input cannot represent", () => {
    expect(formatDatetimeLocal(new Date("-000584-05-28T15:00:00Z"))).toBe("");
    expect(formatDatetimeLocal(new Date(10000, 0, 1))).toBe("");
  });
});

describe("parseDatetimeLocal", () => {
  it("reads years 1-99 literally instead of as 1901-1999", () => {
    const date = parseDatetimeLocal("0050-06-15T12:00");
    expect(date?.getFullYear()).toBe(50);
    expect(date?.getMonth()).toBe(5);
    expect(date?.getDate()).toBe(15);
    expect(date?.getHours()).toBe(12);
    expect(parseDatetimeLocal("0001-01-01T00:00")?.getFullYear()).toBe(1);
    expect(parseDatetimeLocal("0099-12-31T23:59:58")?.getFullYear()).toBe(99);
  });

  it("round-trips early years and leaves ordinary dates unchanged", () => {
    for (const value of ["0050-06-15T12:00:00", "0500-06-15T12:00:00", "1500-02-28T23:59:59", "2024-02-29T00:00:00"]) {
      expect(formatDatetimeLocal(parseDatetimeLocal(value)!)).toBe(value);
    }
    expect(parseDatetimeLocal("2026-06-15T12:00")?.getTime()).toBe(new Date(2026, 5, 15, 12, 0, 0).getTime());
    expect(parseDatetimeLocal("")).toBeNull();
  });
});

describe("stepping from the simulated time", () => {
  it("advances one hour per step through the repeated hour when daylight saving time ends", () => {
    const { input, state, controls } = createWiredControls(new Date("2026-11-01T07:00:00Z"));
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      controls.stepTime(1);
      seen.push(state.current.toISOString());
    }
    expect(seen).toEqual([
      "2026-11-01T08:00:00.000Z",
      "2026-11-01T09:00:00.000Z",
      "2026-11-01T10:00:00.000Z",
      "2026-11-01T11:00:00.000Z",
    ]);
    expect(input.value).toBe("2026-11-01T03:00:00");
    for (let i = 0; i < 4; i++) controls.stepTime(-1);
    expect(state.current.toISOString()).toBe("2026-11-01T07:00:00.000Z");
  });

  it("does not stall playback in the repeated hour", () => {
    const { state, controls } = createWiredControls(new Date("2026-11-01T07:00:00Z"));
    controls.startPlayback();
    vi.advanceTimersByTime(200 * 5);
    controls.stopPlayback();
    expect(state.current.toISOString()).toBe("2026-11-01T12:00:00.000Z");
  });

  it("steps from the simulated time when the field is empty", () => {
    const { input, state, controls } = createWiredControls(new Date("2024-04-08T18:00:00Z"));
    input.value = "";
    controls.stepTime(1);
    expect(state.current.toISOString()).toBe("2024-04-08T19:00:00.000Z");
    expect(input.value).toBe("2024-04-08T12:00:00");
  });

  it("restores a cleared field to the simulated time on blur", () => {
    const { input } = createWiredControls(new Date("2024-04-08T18:00:00Z"));
    input.value = "";
    input.dispatchEvent(new Event("blur"));
    expect(input.value).toBe("2024-04-08T11:00:00");
  });

  it("steps years the field cannot show without jumping to the present", () => {
    const start = new Date("-000584-05-28T15:00:00Z");
    const { input, state, controls } = createWiredControls(start);
    expect(input.value).toBe("");
    controls.stepTime(1);
    expect(state.current.getTime()).toBe(start.getTime() + HOUR_MS);
    expect(input.value).toBe("");
    input.dispatchEvent(new Event("blur"));
    expect(input.value).toBe("");
  });

  it("steps and shows years below 1000", () => {
    const { input, state, controls } = createWiredControls(new Date("0500-06-15T12:00:00Z"));
    expect(input.value.startsWith("0500-06-15T")).toBe(true);
    controls.stepTime(1);
    expect(state.current.toISOString()).toBe("0500-06-15T13:00:00.000Z");
    expect(input.value.startsWith("0500-06-15T")).toBe(true);
  });

  it("crosses the year-9999 limit of the field without stalling", () => {
    const start = new Date(9999, 11, 31, 23, 0, 0);
    const { input, state, controls } = createWiredControls(start);
    controls.stepTime(1);
    controls.stepTime(1);
    expect(state.current.getTime()).toBe(start.getTime() + 2 * HOUR_MS);
    expect(input.value).toBe("");
  });

  it("Now applies the current instant", () => {
    const { input, state, controls } = createWiredControls(new Date("2024-04-08T18:00:00Z"));
    controls.jumpToNow();
    expect(state.current.toISOString()).toBe("2026-11-29T19:00:00.000Z");
    expect(input.value).toBe("2026-11-29T11:00:00");
  });
});

describe("persisted time", () => {
  it("is not saved until the user chooses one", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    });
    expect(loadSettings().datetime).toBeUndefined();

    const saver = createSettingsSaver();
    saver.save({ viewMode: "topocentric" });
    saver.flush();
    const saved = JSON.parse(store.get("once-around-settings")!);
    expect(saved.viewMode).toBe("topocentric");
    expect("datetime" in saved).toBe(false);
    expect(loadSettings().datetime).toBeUndefined();

    saver.save({ datetime: "2024-04-08T18:00:00.000Z" });
    saver.flush();
    expect(loadSettings().datetime).toBe("2024-04-08T18:00:00.000Z");
  });
});
