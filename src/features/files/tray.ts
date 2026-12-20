/** The paths saved for the tray. Anything unreadable counts as an empty tray. */
export function parseTray(text: string): string[] {
  try {
    const data: unknown = JSON.parse(text);
    return Array.isArray(data) ? data.filter((path): path is string => typeof path === "string") : [];
  } catch {
    return [];
  }
}

/** The tray with new files first. A file already there is not added twice. */
export function addToTray(tray: string[], paths: string[]): string[] {
  return [...new Set([...paths, ...tray])];
}

/** Last part of a Windows or Unix path. */
export function fileName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}
