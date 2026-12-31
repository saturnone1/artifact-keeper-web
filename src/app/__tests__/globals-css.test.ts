import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const css = readFileSync(join(__dirname, "../globals.css"), "utf-8");

/** Custom properties declared in the first block for `selector`. */
function tokens(selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no ${selector} block in globals.css`);
  const body = css.slice(start, css.indexOf("}", start));
  const map = new Map<string, string>();
  for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    map.set(name, value.trim());
  }
  return map;
}

/** WCAG relative luminance for the theme's opaque sRGB tokens. */
function luminance(value: string): number {
  if (!/^#[a-f0-9]{6}$/i.test(value)) throw new Error('Invalid color ' + value);
  const [r, g, b] = [1, 3, 5].map((index) => {
    const c = parseInt(value.slice(index, index + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg: string, bg: string): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_PAIRS: [string, string][] = [
  ["--foreground", "--background"],
  ["--sidebar-ring", "--sidebar"],
  ["--muted-foreground", "--card"],
  ["--muted-foreground", "--popover"],
  ["--card-foreground", "--card"],
  ["--popover-foreground", "--popover"],
  ["--primary-foreground", "--primary"],
  ["--primary-foreground", "--destructive"],
  ["--muted-foreground", "--accent"],
  ["--secondary-foreground", "--secondary"],
  ["--muted-foreground", "--muted"],
  ["--muted-foreground", "--background"],
  ["--accent-foreground", "--accent"],
  ["--sidebar-foreground", "--sidebar"],
  ["--sidebar-primary-foreground", "--sidebar-primary"],
  ["--sidebar-accent-foreground", "--sidebar-accent"],
];

describe.each([":root", ".light-neutral", ".dark"])("%s theme", (selector) => {
  const palette = new Map([...tokens(":root"), ...tokens(selector)]);
  function color(name: string): string {
    const value = palette.get(name)!;
    const alias = /^var\((--[\w-]+)\)$/.exec(value);
    return alias ? color(alias[1]) : value;
  }

  it.each(TEXT_PAIRS)("%s on %s meets WCAG AA (4.5:1)", (fg, bg) => {
    expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["--background", "--card"])("controls and status text on %s", (bg) => {
    for (const fg of ["--ring", "--input"]) {
      expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(3);
    }
    for (const fg of ["--primary", "--success", "--warning", "--destructive", "--info", "--ring", "--chart-2"]) {
      expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(["--success", "--warning", "--destructive", "--info", "--chart-2"])(
    "%s stays readable on its 10% badge tint",
    (token) => {
      const fg = color(token);
      for (const surface of ["--background", "--card"]) {
        const bg = color(surface);
        const tint = [1, 3, 5].map((index) => {
          const channel = (hex: string) => parseInt(hex.slice(index, index + 2), 16);
          return Math.round(0.1 * channel(fg) + 0.9 * channel(bg))
            .toString(16).padStart(2, "0");
        });
        expect(contrast(fg, "#" + tint.join(""))).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  if (selector === ".light-neutral") {
    it("keeps the white canvas and shared primary, focus and chart colors", () => {
      expect(color("--background")).toBe("#FFFFFF");
      const root = tokens(":root");
      for (const key of ["--primary", "--ring", "--destructive", "--chart-1", "--chart-2"]) {
        expect(palette.get(key)).toBe(root.get(key));
      }
    });
  }
});
