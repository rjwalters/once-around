/**
 * Settings persistence module.
 * Saves and restores user preferences to localStorage with debouncing.
 */

const STORAGE_KEY = "once-around-settings";
const DEBOUNCE_MS = 500;

// Increment this when coordinate system or camera orientation changes
// to invalidate old saved camera quaternions
const SETTINGS_VERSION = 4;

export type ViewMode = 'geocentric' | 'topocentric' | 'hubble' | 'jwst';

export interface Settings {
  // Settings schema version (for migration)
  version: number;

  // Camera state
  cameraQuaternion: { x: number; y: number; z: number; w: number };
  fov: number;

  // Time and display settings
  // ISO string. Present only once the user has chosen a time; absent means
  // "open at the current time".
  datetime?: string;
  magnitude: number;

  // UI toggles
  constellationsVisible: boolean;
  labelsVisible: boolean;
  videosVisible: boolean;
  orbitsVisible: boolean;
  dsosVisible: boolean;
  deepFieldsVisible: boolean;
  meteorShowersVisible: boolean;
  issVisible: boolean;
  nightVisionEnabled: boolean;
  arModeEnabled: boolean;
  horizonVisible: boolean;

  // View mode
  viewMode: ViewMode;

  // Observer location
  observerLatitude: number;
  observerLongitude: number;
  observerName: string;

  // Atmospheric scintillation (twinkling) intensity (0-1)
  seeingIntensity: number;

  // Topocentric clouds (0-1) and ice-crystal population for halos
  cloudAmount: number;
  crystalPreset: string;
}

const DEFAULT_SETTINGS: Settings = {
  version: SETTINGS_VERSION,
  cameraQuaternion: { x: 0, y: 0, z: 0, w: 1 },
  fov: 60,
  magnitude: 6.5,
  constellationsVisible: false,
  labelsVisible: false,
  videosVisible: true,
  orbitsVisible: false,
  dsosVisible: false,
  deepFieldsVisible: false,
  meteorShowersVisible: false,
  issVisible: true,
  nightVisionEnabled: false,
  arModeEnabled: false,
  horizonVisible: false,
  viewMode: 'geocentric',

  // Default: San Francisco
  observerLatitude: 37.7749,
  observerLongitude: -122.4194,
  observerName: "San Francisco, USA",

  // Atmospheric scintillation - "Average" seeing by default
  seeingIntensity: 0.7,

  cloudAmount: 0,
  crystalPreset: "mixed",
};

/**
 * Load settings from localStorage.
 * Returns default settings if none exist or on parse error.
 * Resets camera quaternion if settings version changed (coordinate system fix).
 */
export function loadSettings(): Settings {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return { ...DEFAULT_SETTINGS };
    }
    const parsed = JSON.parse(stored);
    // Merge with defaults to handle missing fields from older versions
    const settings = { ...DEFAULT_SETTINGS, ...parsed };

    // Validate observer location - must be valid numbers within range
    // This prevents corrupted localStorage values from breaking the horizon
    if (typeof settings.observerLatitude !== 'number' ||
        isNaN(settings.observerLatitude) ||
        settings.observerLatitude < -90 ||
        settings.observerLatitude > 90) {
      console.warn("Invalid observerLatitude, resetting to default");
      settings.observerLatitude = DEFAULT_SETTINGS.observerLatitude;
    }
    if (typeof settings.observerLongitude !== 'number' ||
        isNaN(settings.observerLongitude) ||
        settings.observerLongitude < -180 ||
        settings.observerLongitude > 180) {
      console.warn("Invalid observerLongitude, resetting to default");
      settings.observerLongitude = DEFAULT_SETTINGS.observerLongitude;
    }

    // Check version - reset camera quaternion if outdated (coordinate system changed)
    if (!parsed.version || parsed.version < SETTINGS_VERSION) {
      console.log("Settings version changed, resetting camera orientation");
      settings.version = SETTINGS_VERSION;
      settings.cameraQuaternion = DEFAULT_SETTINGS.cameraQuaternion;
    }

    return settings;
  } catch {
    console.warn("Failed to load settings, using defaults");
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Save settings to localStorage immediately.
 */
function saveSettingsImmediate(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.warn("Failed to save settings:", err);
  }
}

/**
 * Debounced settings saver returned by {@link createSettingsSaver}.
 */
export interface SettingsSaver {
  save: (settings: Partial<Settings>) => void;
  flush: () => void;
}

/**
 * Create a debounced settings saver.
 * Returns a function that saves settings after a delay,
 * coalescing multiple rapid calls into a single save.
 */
export function createSettingsSaver(): SettingsSaver {
  let currentSettings = loadSettings();
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  function save(updates: Partial<Settings>): void {
    // Merge updates into current settings
    currentSettings = { ...currentSettings, ...updates };

    // Clear any pending save
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }

    // Schedule a new save
    timeoutId = setTimeout(() => {
      saveSettingsImmediate(currentSettings);
      timeoutId = null;
    }, DEBOUNCE_MS);
  }

  function flush(): void {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
      saveSettingsImmediate(currentSettings);
    }
  }

  return { save, flush };
}
