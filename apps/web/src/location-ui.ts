/**
 * Location UI management - search, keyboard navigation, geolocation button.
 */

import { isValidLatitude, isValidLongitude, type ObserverLocation } from "./location";
import type { City } from "./cityData";

export interface LocationUIOptions {
  searchCities: (query: string, signal?: AbortSignal) => Promise<City[]>;
  setLocationFromCity: (city: City) => void;
  setLocation: (location: { latitude: number; longitude: number; name: string }) => void;
  requestGeolocation: () => Promise<ObserverLocation | null>;
  getLocation: () => ObserverLocation;
}

export interface LocationUI {
  updateDisplay: (location: ObserverLocation) => void;
  setupEventListeners: () => void;
  checkUrlParams: () => void;
}

/**
 * Create location UI handlers for search, manual input, and geolocation.
 */
export function createLocationUI(options: LocationUIOptions): LocationUI {
  const { searchCities, setLocationFromCity, setLocation, requestGeolocation, getLocation } = options;

  // Get DOM elements
  const locationSearchInput = document.getElementById("location-search") as HTMLInputElement | null;
  const locationResults = document.getElementById("location-results");
  const locationLatInput = document.getElementById("location-lat") as HTMLInputElement | null;
  const locationLonInput = document.getElementById("location-lon") as HTMLInputElement | null;
  const locationGeolocateBtn = document.getElementById("location-geolocate");
  const locationNameEl = document.getElementById("location-name");

  // Search state
  let searchResultsList: City[] = [];
  let selectedIndex = -1;
  let debounceTimer: number | undefined;
  let abortController: AbortController | undefined;
  let requestSeq = 0;
  const SEARCH_DEBOUNCE_MS = 300;

  function updateDisplay(location: ObserverLocation): void {
    if (locationNameEl) {
      locationNameEl.textContent = location.name ?? "Custom Location";
    }
    if (locationLatInput) {
      locationLatInput.value = location.latitude.toFixed(4);
    }
    if (locationLonInput) {
      locationLonInput.value = location.longitude.toFixed(4);
    }
  }

  function escapeHtml(s: string): string {
    return s.replace(
      /[&<>"']/g,
      (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string
    );
  }

  function renderResults(): void {
    if (!locationResults) return;

    if (searchResultsList.length === 0) {
      locationResults.classList.remove("visible");
      return;
    }

    locationResults.innerHTML = searchResultsList
      .map(
        (city, i) => `
      <div class="location-result${i === selectedIndex ? " selected" : ""}" data-index="${i}">
        <span class="location-result-name">${escapeHtml(city.name)}</span>
        <span class="location-result-country">${escapeHtml(city.country)}</span>
      </div>
    `
      )
      .join("");

    locationResults.classList.add("visible");
  }

  function showStatus(text: string): void {
    if (!locationResults) return;
    locationResults.innerHTML = `<div class="location-result-status">${escapeHtml(text)}</div>`;
    locationResults.classList.add("visible");
  }

  function hideResults(): void {
    if (locationResults) {
      locationResults.classList.remove("visible");
    }
    selectedIndex = -1;
  }

  function selectResult(index: number): void {
    if (index >= 0 && index < searchResultsList.length) {
      const city = searchResultsList[index];
      setLocationFromCity(city);
      hideResults();
      if (locationSearchInput) {
        locationSearchInput.value = "";
        locationSearchInput.blur();
      }
    }
  }

  function applyManualCoordinates(): void {
    const lat = parseFloat(locationLatInput?.value ?? "");
    const lon = parseFloat(locationLonInput?.value ?? "");
    if (!isValidLatitude(lat) || !isValidLongitude(lon)) {
      // Rejected (blank or out of range): put the coordinates in use back in
      // the inputs so they never show a location the sky is not drawn for, and
      // a stale bad value cannot block a later edit to the other field.
      updateDisplay(getLocation());
      return;
    }
    setLocation({
      latitude: lat,
      longitude: lon,
      name: "Custom",
    });
  }

  function setupEventListeners(): void {
    // Search input handlers
    if (locationSearchInput) {
      locationSearchInput.addEventListener("input", () => {
        const query = locationSearchInput.value.trim();

        if (debounceTimer !== undefined) {
          clearTimeout(debounceTimer);
          debounceTimer = undefined;
        }
        if (abortController) {
          abortController.abort();
          abortController = undefined;
        }

        if (query.length === 0) {
          hideResults();
          searchResultsList = [];
          return;
        }

        debounceTimer = window.setTimeout(async () => {
          const seq = ++requestSeq;
          abortController = new AbortController();
          const signal = abortController.signal;
          showStatus("Searching…");

          try {
            const results = await searchCities(query, signal);
            if (seq !== requestSeq) return; // a newer query superseded us
            searchResultsList = results;
            selectedIndex = results.length > 0 ? 0 : -1;
            if (results.length === 0) {
              showStatus("No matches");
            } else {
              renderResults();
            }
          } catch (err) {
            if ((err as Error).name === "AbortError") return;
            if (seq !== requestSeq) return;
            console.warn("City search failed:", err);
            showStatus("Search failed");
          }
        }, SEARCH_DEBOUNCE_MS);
      });

      locationSearchInput.addEventListener("keydown", (e) => {
        if (searchResultsList.length === 0) return;

        switch (e.key) {
          case "ArrowDown":
            e.preventDefault();
            selectedIndex = Math.min(selectedIndex + 1, searchResultsList.length - 1);
            renderResults();
            break;
          case "ArrowUp":
            e.preventDefault();
            selectedIndex = Math.max(selectedIndex - 1, 0);
            renderResults();
            break;
          case "Enter":
            e.preventDefault();
            selectResult(selectedIndex);
            break;
          case "Escape":
            hideResults();
            locationSearchInput.blur();
            break;
        }
      });

      locationSearchInput.addEventListener("blur", () => {
        setTimeout(hideResults, 150);
      });
    }

    // Click on location result
    if (locationResults) {
      locationResults.addEventListener("click", (e) => {
        const target = (e.target as HTMLElement).closest(".location-result");
        if (target) {
          const index = parseInt(target.getAttribute("data-index") || "-1", 10);
          selectResult(index);
        }
      });
    }

    // Manual lat/lon input
    if (locationLatInput) {
      locationLatInput.addEventListener("change", applyManualCoordinates);
    }
    if (locationLonInput) {
      locationLonInput.addEventListener("change", applyManualCoordinates);
    }

    // Geolocation button
    if (locationGeolocateBtn) {
      locationGeolocateBtn.addEventListener("click", async () => {
        locationGeolocateBtn.setAttribute("disabled", "true");
        locationGeolocateBtn.textContent = "...";

        const result = await requestGeolocation();

        locationGeolocateBtn.removeAttribute("disabled");
        locationGeolocateBtn.textContent = "HERE";

        if (!result) {
          locationGeolocateBtn.textContent = "ERR";
          setTimeout(() => {
            locationGeolocateBtn.textContent = "HERE";
          }, 2000);
        }
      });
    }
  }

  function checkUrlParams(): void {
    const urlLat = new URLSearchParams(window.location.search).get("lat");
    const urlLon = new URLSearchParams(window.location.search).get("lon");
    if (urlLat !== null && urlLon !== null) {
      const lat = parseFloat(urlLat);
      const lon = parseFloat(urlLon);
      if (!isNaN(lat) && !isNaN(lon)) {
        // The app writes the current site into the URL (rounded to 4 decimals)
        // on every location change, so a reload usually carries its own echo.
        // Keep the saved name and full-precision coordinates in that case.
        const current = getLocation();
        if (
          current.latitude.toFixed(4) === lat.toFixed(4) &&
          current.longitude.toFixed(4) === lon.toFixed(4)
        ) {
          return;
        }
        setLocation({ latitude: lat, longitude: lon, name: "URL Location" });
      }
    }
  }

  // Initialize display
  updateDisplay(getLocation());

  return {
    updateDisplay,
    setupEventListeners,
    checkUrlParams,
  };
}
