import type { ForegroundApp } from "../../lib/videoApps";

/** Sites and apps the guard knows. `names` are whole parts of a window title ("Video - YouTube - Edge"). */
export const SITES: { id: string; label: string; names: string[] }[] = [
  { id: "youtube", label: "YouTube", names: ["youtube"] },
  { id: "tiktok", label: "TikTok", names: ["tiktok"] },
  { id: "instagram", label: "Instagram", names: ["instagram", "instagram photos and videos"] },
  { id: "x", label: "X", names: ["x"] },
  { id: "reddit", label: "Reddit", names: ["reddit"] },
  { id: "facebook", label: "Facebook", names: ["facebook"] },
  { id: "netflix", label: "Netflix", names: ["netflix"] },
  { id: "twitch", label: "Twitch", names: ["twitch"] },
  { id: "discord", label: "Discord", names: ["discord"] },
];

/** Windows of the system and of Katadacho itself are never a distraction. */
const IGNORED_PROCESSES = ["explorer.exe", "katadacho.exe"];

/** Titles are cut on " - ", " | ", " / " and the other separators sites use (\u2014 and \u2013 are dashes). */
const SEPARATOR = /\s+[-|/\u2022\u00b7\u2013\u2014:]\s+/;

function titleParts(title: string): string[] {
  return title
    .toLowerCase()
    .split(SEPARATOR)
    .map((part) =>
      part
        // Unread count in front, then what Edge adds when several tabs are open.
        .replace(/^(\(\d+\+?\)|\u2022)\s*/, "")
        .replace(/\s+(and|et) \d+ .*$/, "")
        .trim(),
    );
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Name of the distraction in front, or null. `words` are the user's own, looked for anywhere in the title. */
export function findDistraction(app: ForegroundApp, sites: string[], words: string[]): string | null {
  const process = app.process.trim().toLowerCase();
  if (IGNORED_PROCESSES.includes(process)) return null;

  const parts = [...titleParts(app.title), process.replace(/\.exe$/, "")];
  const site = SITES.find(
    ({ id, names }) =>
      sites.includes(id) &&
      // A Reddit post only shows its community: "Title : r/pics".
      parts.some((part) => names.includes(part) || (id === "reddit" && /^r\/\w+$/.test(part))),
  );
  if (site) return site.label;

  const haystack = `${app.title} ${process}`;
  return (
    words.find((word) =>
      new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(word.trim())}(?![\\p{L}\\p{N}])`, "iu").test(haystack),
    ) ?? null
  );
}
