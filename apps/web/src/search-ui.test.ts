import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchItem, SearchResult } from "./search";
import { createSearchUI, type SearchUIOptions } from "./search-ui";

const showToast = vi.hoisted(() => vi.fn());
vi.mock("./toast", () => ({ showToast }));

// Index entries carry the RA/Dec from when the index was built (page load).
const INDEX: SearchItem[] = [
  { name: "Moon", type: "moon", ra: 133.6, dec: 18.58, subtitle: "Earth's Moon" },
  { name: "C/2020 F3 NEOWISE", type: "comet", ra: 218.88, dec: -33.12 },
  { name: "Mars", type: "planet", ra: 10, dec: 10 },
  { name: "Earth", type: "planet", ra: 0, dec: 0, subtitle: "Home Planet (visible from JWST)" },
  { name: "Vega", type: "star", ra: 279.23, dec: 38.78 },
];

const LIVE: Record<string, { ra: number; dec: number }> = {
  Moon: { ra: 214.61, dec: -18.99 },
  "C/2020 F3 NEOWISE": { ra: 116.45, dec: 46.89 },
  Mars: { ra: 156.25, dec: 12.54 },
};

function setup(overrides: Partial<SearchUIOptions> = {}) {
  const navigateToResult = vi.fn<(result: SearchResult) => void>();
  const ui = createSearchUI({
    getSearchIndex: () => INDEX,
    navigateToResult,
    getPlanetPosition: (name) => LIVE[name] ?? null,
    getEarthPosition: () => null,
    isJWSTMode: () => false,
    getMoonPositionJWST: () => null,
    ...overrides,
  });
  const target = () => {
    const result = navigateToResult.mock.calls.at(-1)?.[0];
    return result ? { name: result.name, ra: result.ra, dec: result.dec } : null;
  };
  return { ui, navigateToResult, target };
}

beforeEach(() => {
  showToast.mockClear();
  // No search box in the unit test: only the navigation logic is exercised.
  vi.stubGlobal("document", { getElementById: () => null });
});
afterEach(() => vi.unstubAllGlobals());

describe("search navigation uses live positions", () => {
  it("sends Earth's Moon to its current position, not the indexed one", () => {
    const { ui, target } = setup();
    expect(ui.navigateToObject("Moon")).toBe(true);
    expect(target()).toEqual({ name: "Moon", ...LIVE.Moon });
  });

  it("sends a comet to its current position, not the indexed one", () => {
    const { ui, target } = setup();
    expect(ui.navigateToObject("NEOWISE")).toBe(true);
    expect(target()).toEqual({ name: "C/2020 F3 NEOWISE", ...LIVE["C/2020 F3 NEOWISE"] });
  });

  it("still refreshes planets and leaves fixed objects alone", () => {
    const { ui, target } = setup();
    ui.navigateToObject("Mars");
    expect(target()).toEqual({ name: "Mars", ...LIVE.Mars });
    ui.navigateToObject("Vega");
    expect(target()).toEqual({ name: "Vega", ra: 279.23, dec: 38.78 });
  });
});

describe("Moon in JWST mode", () => {
  it("uses the position the JWST layer draws, not the geocentric one", () => {
    const drawn = { ra: 15.2, dec: 6.1 };
    const { ui, target } = setup({
      isJWSTMode: () => true,
      getEarthPosition: () => ({ ra: 13.67, dec: 5.85 }),
      getMoonPositionJWST: () => drawn,
    });
    ui.navigateToObject("Moon");
    expect(target()).toEqual({ name: "Moon", ...drawn });
  });

  it("ignores the JWST Moon position outside JWST mode", () => {
    const { ui, target } = setup({ getMoonPositionJWST: () => ({ ra: 15.2, dec: 6.1 }) });
    ui.navigateToObject("Moon");
    expect(target()).toEqual({ name: "Moon", ...LIVE.Moon });
  });
});

describe("Earth entry", () => {
  it("is not a result outside JWST mode, so the placeholder RA/Dec is never a target", () => {
    const { ui, target } = setup();
    // "Earth" falls through to the next match (the Moon's subtitle is "Earth's Moon").
    expect(ui.navigateToObject("Earth")).toBe(true);
    expect(target()?.name).toBe("Moon");
    expect(target()).not.toMatchObject({ ra: 0, dec: 0 });
  });

  it("is not found when nothing else matches", () => {
    const { ui, navigateToResult } = setup({
      getSearchIndex: () => INDEX.filter((item) => item.name === "Earth"),
    });
    expect(ui.navigateToObject("Earth")).toBe(false);
    expect(navigateToResult).not.toHaveBeenCalled();
  });

  it("navigates to the live Earth position in JWST mode", () => {
    const earth = { ra: 244.79, dec: -21.41 };
    const { ui, target } = setup({ isJWSTMode: () => true, getEarthPosition: () => earth });
    expect(ui.navigateToObject("Earth")).toBe(true);
    expect(target()).toEqual({ name: "Earth", ...earth });
  });
});
