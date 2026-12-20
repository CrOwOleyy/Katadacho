import { describe, expect, it } from "vitest";
import { addToTray, fileName, parseTray } from "./tray";

describe("file tray", () => {
  it("survives an empty or broken save", () => {
    expect(parseTray("")).toEqual([]);
    expect(parseTray('{"a":1}')).toEqual([]);
    expect(parseTray('["C:\\\\a.txt", 3]')).toEqual(["C:\\a.txt"]);
  });

  it("puts new files first, without duplicates", () => {
    expect(addToTray(["a", "b"], ["c", "b"])).toEqual(["c", "b", "a"]);
  });

  it("names files and folders", () => {
    expect(fileName("C:\\Users\\me\\a.txt")).toBe("a.txt");
    expect(fileName("/home/me/photos/")).toBe("photos");
  });
});
