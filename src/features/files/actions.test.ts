import { describe, expect, it } from "vitest";
import { dropAction, dropActions } from "./actions";

const file = { isFolder: false, size: 2048 };
const folder = { isFolder: true, size: 0 };

describe("Smart Drop", () => {
  it("only offers matching image conversions and respects the phone setting", () => {
    expect(dropActions(["picture.PNG"], [file], true)).toEqual(["tray", "copyPaths", "archive", "jpeg", "phone"]);
    for (const path of ["photo.jpg", "photo.JPEG", "image.bmp"]) {
      expect(dropActions([path], [file], false)).toEqual(["tray", "copyPaths", "archive", "png"]);
    }
    expect(dropActions(["picture.png.exe"], [file], false)).toEqual(["tray", "copyPaths", "archive"]);
  });

  it("compresses selections together and never sends folders to the phone", () => {
    expect(dropActions(["a.png", "b.jpg"], [file, file], true)).toEqual(["tray", "copyPaths", "archive", "phone"]);
    expect(dropActions(["a.png", "b"], [file, folder], true)).toEqual(["tray", "copyPaths", "archive"]);
    expect(dropActions(["folder.jpg"], [folder], true)).toEqual(["tray", "copyPaths", "archive"]);
  });

  it("falls back to the tray for a quick drop outside the action tiles", () => {
    expect(dropAction(undefined)).toBe("tray");
    expect(dropAction("unexpected")).toBe("tray");
    expect(dropAction("phone")).toBe("phone");
    expect(dropActions(["missing"], [null], true)).toEqual(["tray", "copyPaths"]);
    expect(dropActions(["loading"], [], true)).toEqual(["tray", "copyPaths"]);
  });
});
