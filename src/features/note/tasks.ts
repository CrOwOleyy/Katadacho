/** `[ ] buy milk` or `[x] buy milk`, with or without spaces around. */
const TASK = /^(\s*\[)([ xX]?)(\]\s*)(.*)$/;

export interface Task {
  done: boolean;
  text: string;
}

/** The checkbox on this line of the note, or null for plain text. */
export function parseTask(line: string): Task | null {
  const match = TASK.exec(line);
  return match ? { done: match[2].toLowerCase() === "x", text: match[4] } : null;
}

/** The note with the checkbox on line `index` ticked or unticked. Other lines are untouched. */
export function toggleTask(note: string, index: number): string {
  return note
    .split("\n")
    .map((line, i) =>
      i === index
        ? line.replace(TASK, (_, open: string, mark: string, close: string, text: string) => `${open}${mark.toLowerCase() === "x" ? " " : "x"}${close}${text}`)
        : line,
    )
    .join("\n");
}
