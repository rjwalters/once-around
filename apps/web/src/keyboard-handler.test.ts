import { describe, it, expect } from "vitest";
import { isKeyOwnedByControl } from "./keyboard-handler";

// vitest runs under the "node" environment, so stand in for elements with the
// only fields the guard reads.
function el(tagName: string, type?: string, isContentEditable = false): EventTarget {
  return { tagName, type, isContentEditable } as unknown as EventTarget;
}

const ARROWS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

describe("isKeyOwnedByControl", () => {
  it("leaves keys alone when focus is not on a form control", () => {
    for (const key of ["l", "?", " ", "Escape", ...ARROWS]) {
      expect(isKeyOwnedByControl(null, key)).toBe(false);
      expect(isKeyOwnedByControl(el("BODY"), key)).toBe(false);
      expect(isKeyOwnedByControl(el("CANVAS"), key)).toBe(false);
      expect(isKeyOwnedByControl(el("BUTTON", "button"), key)).toBe(false);
    }
  });

  it("gives every key to text-entry controls", () => {
    const targets = [
      el("INPUT", "text"),
      el("INPUT", "search"),
      el("INPUT", "datetime-local"),
      el("INPUT", "number"),
      el("TEXTAREA", "textarea"),
      el("DIV", undefined, true),
    ];
    for (const target of targets) {
      for (const key of ["l", "?", " ", ...ARROWS]) {
        expect(isKeyOwnedByControl(target, key)).toBe(true);
      }
    }
  });

  it("keeps shortcuts and arrow keys alive after clicking a checkbox", () => {
    const checkbox = el("INPUT", "checkbox");
    for (const key of ["l", "c", "?", "/", ...ARROWS]) {
      expect(isKeyOwnedByControl(checkbox, key)).toBe(false);
    }
    // Space toggles the checkbox itself, so it must not also fire a shortcut.
    expect(isKeyOwnedByControl(checkbox, " ")).toBe(true);
  });

  it("gives a range slider its navigation keys but not the letter shortcuts", () => {
    const slider = el("INPUT", "range");
    for (const key of [...ARROWS, "Home", "End", "PageUp", "PageDown"]) {
      expect(isKeyOwnedByControl(slider, key)).toBe(true);
    }
    for (const key of ["l", "d", "?", " "]) {
      expect(isKeyOwnedByControl(slider, key)).toBe(false);
    }
  });

  it("gives a select its arrows and activation keys", () => {
    const select = el("SELECT", "select-one");
    for (const key of [...ARROWS, " ", "Enter"]) {
      expect(isKeyOwnedByControl(select, key)).toBe(true);
    }
    expect(isKeyOwnedByControl(select, "?")).toBe(false);
  });
});
