import { describe, expect, it } from "vitest";
import { motionConfig } from "../hooks/useMotion";
import { CLASSIC, THEMES, hexColor, islandStyle, readableColors, themeName } from "./appearance";

describe("island appearance", () => {
  it("only accepts complete hex colors", () => {
    expect(hexColor("aBCDEF")).toBe("#abcdef");
    expect(hexColor("#00ffee")).toBe("#00ffee");
    expect(hexColor("#00ff")).toBeNull();
    expect(hexColor("url(bad)")).toBeNull();
    expect(hexColor("#00000000")).toBeNull();
  });

  it("keeps all preset colors unchanged and recognizes customized settings", () => {
    for (const [name, theme] of Object.entries(THEMES)) {
      expect(themeName({ ...theme })).toBe(name);
      expect(readableColors(theme)).toEqual({ accent: theme.accent, surface: theme.surface });
    }
    expect(themeName({ ...CLASSIC, blur: 4 })).toBe("Custom");
    expect(themeName({ ...CLASSIC })).toBe("Classic");
  });

  it("preserves dark surfaces and keeps a dark accent readable", () => {
    const colors = readableColors({ ...CLASSIC, accent: "#000000", surface: "#ffffff" });
    expect(colors.surface).toBe("#444444");
    expect(parseInt(colors.accent.slice(1, 3), 16)).toBeGreaterThan(170);
  });

  it("changes just the background opacity and keeps the hidden handle free of effects", () => {
    const style = islandStyle(THEMES.Iris, true);
    expect(style.backgroundColor).toContain("0.9)");
    expect(style.opacity).toBeUndefined();
    expect(style.borderRadius).toBe("0 0 28px 28px");
    expect(style.boxShadow).toBeTruthy();
    expect(style.backdropFilter).toContain("18px");
    expect(style["--waveform-color"]).toBe(THEMES.Iris.accent);
    expect(islandStyle(CLASSIC, false)["--waveform-color"]).toBe("#ef4444");
    expect(islandStyle(THEMES.Iris, false, false).boxShadow).toBeUndefined();
    expect(islandStyle(THEMES.Iris, false, false).backdropFilter).toBeUndefined();
    expect(islandStyle(CLASSIC, true).borderRadius).toBe("28px");
    expect(islandStyle(CLASSIC, false).borderRadius).toBe("9999px");
    expect(islandStyle(THEMES.Ember, false).borderRadius).toBe("10px");
  });

  it("respects animation speed and the global switch independently of the appearance preset", () => {
    expect(motionConfig(true, 1, 140, "spring").resize).toMatchObject({ type: "spring", stiffness: 400 });
    expect(motionConfig(true, 2, 140, "smooth").resize).toMatchObject({ type: "tween", duration: 0.16 });
    const instant = motionConfig(true, 1, 140, "instant");
    expect(instant.resize).toEqual({ duration: 0 });
    expect(instant.islandFade).toEqual({ duration: 0 });
    expect(instant.tabSeconds).toBe(0.14);
    expect(motionConfig(false, 1, 140, "smooth").resize).toEqual({ duration: 0 });
  });
});
