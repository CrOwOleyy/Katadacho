import { describe, expect, it } from "vitest";
import { parseTask, toggleTask } from "./tasks";

describe("note tasks", () => {
  it("reads checkboxes and leaves other lines alone", () => {
    expect(parseTask("[ ] milk")).toEqual({ done: false, text: "milk" });
    expect(parseTask("[]milk")).toEqual({ done: false, text: "milk" });
    expect(parseTask("  [X] milk")).toEqual({ done: true, text: "milk" });
    expect(parseTask("see [x] there")).toBeNull();
    expect(parseTask("[link] milk")).toBeNull();
  });

  it("toggles only the chosen line", () => {
    const note = "list\n[ ] milk\n[x] $& bread";
    expect(toggleTask(note, 1)).toBe("list\n[x] milk\n[x] $& bread");
    expect(toggleTask(note, 2)).toBe("list\n[ ] milk\n[ ] $& bread");
    expect(toggleTask(note, 0)).toBe(note);
  });
});
