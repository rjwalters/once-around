import { describe, it, expect, afterEach, vi } from "vitest";
import { setupModalClose } from "./modal-utils";

// vitest runs under the "node" environment: stand in for the modal element and
// for `window`'s keydown listeners.
function fakeModal(): HTMLElement {
  const classes = new Set<string>();
  return {
    classList: {
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
      contains: (c: string) => classes.has(c),
    },
    addEventListener: () => {},
  } as unknown as HTMLElement;
}

function stubWindow(): (key: string) => void {
  const listeners: Array<(e: { key: string }) => void> = [];
  vi.stubGlobal("window", {
    addEventListener: (type: string, fn: (e: { key: string }) => void) => {
      if (type === "keydown") listeners.push(fn);
    },
  });
  return (key) => listeners.forEach((fn) => fn({ key }));
}

describe("setupModalClose", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("closes an open modal on Escape by default", () => {
    const press = stubWindow();
    const modal = fakeModal();
    setupModalClose(modal, null);

    press("a");
    expect(modal.classList.contains("hidden")).toBe(false);
    press("Escape");
    expect(modal.classList.contains("hidden")).toBe(true);
  });

  it("does not close on Escape when closeOnEscape is false", () => {
    const press = stubWindow();
    const modal = fakeModal();
    setupModalClose(modal, null, { closeOnEscape: false });

    press("Escape");
    expect(modal.classList.contains("hidden")).toBe(false);
  });

  it("returns focus to the opener when closing with focus inside the modal", () => {
    const press = stubWindow();
    const modal = fakeModal();
    const inside = {};
    (modal as unknown as { contains: (n: unknown) => boolean }).contains = (n) => n === inside;
    const focus = vi.fn();
    const opener = { focus } as unknown as HTMLElement;
    setupModalClose(modal, null, { returnFocusTo: opener });

    // Focus elsewhere on the page: closing must not steal it.
    vi.stubGlobal("document", { activeElement: {} });
    press("Escape");
    expect(focus).not.toHaveBeenCalled();

    modal.classList.remove("hidden");
    vi.stubGlobal("document", { activeElement: inside });
    press("Escape");
    expect(modal.classList.contains("hidden")).toBe(true);
    expect(focus).toHaveBeenCalledTimes(1);
  });
});
