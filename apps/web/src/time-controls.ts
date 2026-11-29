/**
 * Time step controls for navigating through time.
 */

import { parseDatetimeLocal } from "./ui";

export interface TimeStepUnit {
  label: string;
  ms: number;
  description: string;
}

export const TIME_STEP_UNITS: TimeStepUnit[] = [
  { label: "1h", ms: 60 * 60 * 1000, description: "1 hour - watch Jupiter's moons move" },
  { label: "1d", ms: 24 * 60 * 60 * 1000, description: "1 day - watch planets move against stars" },
  { label: "1w", ms: 7 * 24 * 60 * 60 * 1000, description: "1 week - watch outer planets and retrograde" },
];

const PLAY_INTERVAL_MS = 200; // Step every 200ms when playing

export interface TimeControlsOptions {
  datetimeInput: HTMLInputElement;
  onJumpToNow?: () => void;
  /** Leave live observation before any user-requested simulation change. */
  onBeforeTimeChange?: () => void;
  /**
   * The app's simulated instant. Steps start from this rather than from the
   * field's text, which cannot hold every instant: it is blank for years it
   * cannot show, blank while partly edited, and ambiguous in the repeated hour
   * when daylight saving time ends.
   */
  getCurrentDate?: () => Date;
  /**
   * Apply a stepped instant directly. Without it the controls fall back to a
   * "change" event on the field, which re-parses the wall-clock text.
   */
  onTimeChange?: (date: Date) => void;
}

export interface TimeControls {
  stepTime: (direction: 1 | -1) => void;
  jumpToNow: () => void;
  startPlayback: () => void;
  stopPlayback: () => void;
  togglePlayback: () => void;
  cycleStepUnit: () => void;
  isPlaying: () => boolean;
  getCurrentStepUnit: () => TimeStepUnit;
  setupEventListeners: () => void;
}

/**
 * Format a Date to datetime-local input value format.
 *
 * The year is zero-padded to four digits, as datetime-local requires. Years
 * the input cannot represent (before 1 CE or after 9999) give "", which shows
 * the field's empty placeholder instead of a rejected value.
 */
export function formatDatetimeLocal(date: Date, withSeconds = true): string {
  const fullYear = date.getFullYear();
  if (!(fullYear >= 1 && fullYear <= 9999)) return "";
  const year = String(fullYear).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  if (!withSeconds) return `${year}-${month}-${day}T${hours}:${minutes}`;
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
}

/**
 * Create time controls for stepping through time.
 */
export function createTimeControls(options: TimeControlsOptions): TimeControls {
  const { datetimeInput, onJumpToNow, onBeforeTimeChange, getCurrentDate, onTimeChange } = options;

  let currentStepIndex = 0;
  let playing = false;
  let playInterval: ReturnType<typeof setInterval> | null = null;

  // Get DOM elements
  const timeNowBtn = document.getElementById("time-now");
  const timeBackBtn = document.getElementById("time-back");
  const timeForwardBtn = document.getElementById("time-forward");
  const timePlayBtn = document.getElementById("time-play");
  const timeStepUnitBtn = document.getElementById("time-step-unit");

  function stepTime(direction: 1 | -1): void {
    onBeforeTimeChange?.();
    const currentStep = TIME_STEP_UNITS[currentStepIndex];
    // Step from the simulated instant. The field's text is only a fallback for
    // hosts that do not supply one.
    const currentTime = getCurrentDate?.()
      ?? (datetimeInput.value ? parseDatetimeLocal(datetimeInput.value) : null)
      ?? new Date();
    applyTime(new Date(currentTime.getTime() + direction * currentStep.ms));
  }

  /** Show an instant in the field and make it the simulated time. */
  function applyTime(date: Date): void {
    datetimeInput.value = formatDatetimeLocal(date);
    if (onTimeChange) {
      onTimeChange(date);
    } else {
      datetimeInput.dispatchEvent(new Event("change"));
    }
  }

  function stopPlayback(): void {
    if (!playing) return;
    playing = false;
    if (timePlayBtn) {
      timePlayBtn.textContent = "▶";
      timePlayBtn.classList.remove("playing");
    }
    if (playInterval) {
      clearInterval(playInterval);
      playInterval = null;
    }
  }

  function jumpToNow(): void {
    onBeforeTimeChange?.();
    stopPlayback();

    // Hide eclipse banner when jumping to now
    const eclipseBanner = document.getElementById("eclipse-banner");
    if (eclipseBanner) {
      eclipseBanner.classList.add("hidden");
    }

    applyTime(new Date());

    onJumpToNow?.();
  }

  function startPlayback(): void {
    if (playing) return;
    onBeforeTimeChange?.();
    playing = true;
    if (timePlayBtn) {
      timePlayBtn.textContent = "⏸";
      timePlayBtn.classList.add("playing");
    }
    playInterval = setInterval(() => stepTime(1), PLAY_INTERVAL_MS);
  }

  function togglePlayback(): void {
    if (playing) {
      stopPlayback();
    } else {
      startPlayback();
    }
  }

  function cycleStepUnit(): void {
    currentStepIndex = (currentStepIndex + 1) % TIME_STEP_UNITS.length;
    if (timeStepUnitBtn) {
      timeStepUnitBtn.textContent = TIME_STEP_UNITS[currentStepIndex].label;
      timeStepUnitBtn.title = TIME_STEP_UNITS[currentStepIndex].description;
    }
  }

  function setupEventListeners(): void {
    if (timeNowBtn) {
      timeNowBtn.addEventListener("click", jumpToNow);
    }
    if (timeBackBtn) {
      timeBackBtn.addEventListener("click", () => {
        stopPlayback();
        stepTime(-1);
      });
    }
    if (timeForwardBtn) {
      timeForwardBtn.addEventListener("click", () => {
        stopPlayback();
        stepTime(1);
      });
    }
    if (timePlayBtn) {
      timePlayBtn.addEventListener("click", togglePlayback);
    }
    if (timeStepUnitBtn) {
      timeStepUnitBtn.addEventListener("click", cycleStepUnit);
      timeStepUnitBtn.title = TIME_STEP_UNITS[currentStepIndex].description;
    }

    // Stop playback when user manually changes the datetime input
    datetimeInput.addEventListener("focus", () => {
      onBeforeTimeChange?.();
      stopPlayback();
    });

    // A cleared or half-edited field reports "" and changes nothing, so put the
    // simulated time back rather than leave the field out of step with the sky.
    if (getCurrentDate) {
      datetimeInput.addEventListener("blur", () => {
        if (!parseDatetimeLocal(datetimeInput.value)) {
          datetimeInput.value = formatDatetimeLocal(getCurrentDate());
        }
      });
    }
  }

  return {
    stepTime,
    jumpToNow,
    startPlayback,
    stopPlayback,
    togglePlayback,
    cycleStepUnit,
    isPlaying: () => playing,
    getCurrentStepUnit: () => TIME_STEP_UNITS[currentStepIndex],
    setupEventListeners,
  };
}
