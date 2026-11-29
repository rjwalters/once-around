import { afterEach, describe, expect, it, vi } from "vitest";
import { createLocationUI } from "./location-ui";
import type { ObserverLocation } from "./location";

/** Minimal element stand-in: a value/text holder that records its listeners. */
function fakeElement() {
  const listeners: Record<string, () => void> = {};
  return {
    value: "",
    textContent: "",
    addEventListener: (type: string, fn: () => void) => { listeners[type] = fn; },
    fire: (type: string) => listeners[type]?.(),
  };
}

function setup(initial: ObserverLocation, search = "") {
  const lat = fakeElement();
  const lon = fakeElement();
  const name = fakeElement();
  const elements: Record<string, unknown> = {
    "location-lat": lat,
    "location-lon": lon,
    "location-name": name,
  };
  vi.stubGlobal("document", { getElementById: (id: string) => elements[id] ?? null });
  vi.stubGlobal("window", { location: { search } });

  let current = { ...initial };
  const setLocation = vi.fn((loc: ObserverLocation) => {
    current = { ...loc };
    ui.updateDisplay(current);
  });
  const ui = createLocationUI({
    searchCities: async () => [],
    setLocationFromCity: () => {},
    setLocation,
    requestGeolocation: async () => null,
    getLocation: () => ({ ...current }),
  });
  ui.setupEventListeners();
  return { ui, lat, lon, name, setLocation };
}

const SF = { latitude: 37.7749, longitude: -122.4194, name: "San Francisco, USA" };
const TOKYO = { latitude: 35.6768601, longitude: 139.7638947, name: "Tokyo, Japan" };

afterEach(() => vi.unstubAllGlobals());

describe("manual coordinate inputs", () => {
  it("reverts an out-of-range longitude instead of leaving it displayed", () => {
    const { lon, lat, setLocation } = setup(SF);
    lon.value = "200";
    lon.fire("change");
    expect(setLocation).not.toHaveBeenCalled();
    expect(lon.value).toBe("-122.4194");
    expect(lat.value).toBe("37.7749");
  });

  it("applies a valid latitude edit made after a rejected longitude", () => {
    const { lon, lat, setLocation } = setup(SF);
    lon.value = "200";
    lon.fire("change");
    lat.value = "20";
    lat.fire("change");
    expect(setLocation).toHaveBeenCalledWith({ latitude: 20, longitude: -122.4194, name: "Custom" });
  });

  it.each(["95", "-90.5", "", "abc"])("reverts a rejected latitude %j", (bad) => {
    const { lat, setLocation } = setup(SF);
    lat.value = bad;
    lat.fire("change");
    expect(setLocation).not.toHaveBeenCalled();
    expect(lat.value).toBe("37.7749");
  });

  it("accepts the boundary values", () => {
    const { lat, lon, setLocation } = setup(SF);
    lat.value = "-90";
    lat.fire("change");
    lon.value = "180";
    lon.fire("change");
    expect(setLocation).toHaveBeenLastCalledWith({ latitude: -90, longitude: 180, name: "Custom" });
  });
});

describe("URL lat/lon on start-up", () => {
  it("keeps the saved site when the URL is the app's own 4-decimal echo of it", () => {
    const { ui, name, setLocation } = setup(TOKYO, "?view=topo&lat=35.6769&lon=139.7639");
    ui.checkUrlParams();
    expect(setLocation).not.toHaveBeenCalled();
    expect(name.textContent).toBe("Tokyo, Japan");
  });

  it("still applies a shared link that points somewhere else", () => {
    const { ui, name, setLocation } = setup(TOKYO, "?lat=-33.8688&lon=151.2093");
    ui.checkUrlParams();
    expect(setLocation).toHaveBeenCalledWith({ latitude: -33.8688, longitude: 151.2093, name: "URL Location" });
    expect(name.textContent).toBe("URL Location");
  });

  it("treats a one-coordinate difference as a different site", () => {
    const { ui, setLocation } = setup(TOKYO, "?lat=35.6769&lon=139.7640");
    ui.checkUrlParams();
    expect(setLocation).toHaveBeenCalledTimes(1);
  });

  it("ignores a URL without both coordinates", () => {
    const { ui, setLocation } = setup(TOKYO, "?lat=10");
    ui.checkUrlParams();
    expect(setLocation).not.toHaveBeenCalled();
  });
});
