import { describe, expect, it } from "vitest";
import { findDistraction, SITES } from "./distractions";

const all = SITES.map((site) => site.id);
const chrome = (title: string) => ({ process: "chrome.exe", title: `${title} - Google Chrome` });

describe("focus guard", () => {
  it("recognizes sites from the browser title", () => {
    expect(findDistraction(chrome("(3) Cat video - YouTube"), all, [])).toBe("YouTube");
    expect(findDistraction(chrome("Home / X"), all, [])).toBe("X");
    expect(findDistraction(chrome("Sam (@sam) \u2022 Instagram photos and videos"), all, [])).toBe("Instagram");
    expect(findDistraction(chrome("Look at this : r/pics"), all, [])).toBe("Reddit");
    expect(
      findDistraction({ process: "msedge.exe", title: "YouTube et 3 pages de plus - Personnel \u2013 Microsoft Edge" }, all, []),
    ).toBe("YouTube");
  });

  it("recognizes apps from their program", () => {
    expect(findDistraction({ process: "Discord.exe", title: "#general | Friends" }, all, [])).toBe("Discord");
  });

  it("leaves work alone", () => {
    expect(findDistraction(chrome("YouTube API docs - Google Search"), all, [])).toBeNull();
    expect(findDistraction(chrome("Solve for x in algebra"), all, [])).toBeNull();
    expect(findDistraction({ process: "explorer.exe", title: "YouTube" }, all, [])).toBeNull();
    expect(findDistraction(chrome("Cat video - YouTube"), ["tiktok"], [])).toBeNull();
  });

  it("looks for the user's own words as whole words", () => {
    expect(findDistraction(chrome("Hot deals (c++)"), [], ["c++"])).toBe("c++");
    expect(findDistraction({ process: "steam.exe", title: "Library" }, [], ["Steam"])).toBe("Steam");
    expect(findDistraction(chrome("Upstream changes"), [], ["steam", "stream"])).toBeNull();
  });
});
