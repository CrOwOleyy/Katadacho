import { useLayoutEffect, useMemo, useRef } from "react";
import { addToTray, parseTray } from "../features/files/tray";
import { useDocument } from "./useDocument";

export interface FileTray {
  paths: string[];
  add: (paths: string[]) => void;
  remove: (path: string) => void;
  clear: () => void;
  error: string | null;
}

/** Files kept aside in the island. Only their paths are saved: the files stay where they are. */
export function useFileTray(): FileTray {
  const { value, change, error } = useDocument("tray");
  const paths = useMemo(() => parseTray(value ?? ""), [value]);
  const latest = useRef<string[]>([]);
  const pending = useRef<string[]>([]);

  // A file can arrive before the saved tray, or in the same frame as a completed ZIP.
  useLayoutEffect(() => {
    if (value === null) return;
    latest.current = paths;
    if (pending.current.length > 0) {
      latest.current = addToTray(paths, pending.current);
      pending.current = [];
      change(JSON.stringify(latest.current));
    }
  }, [value, paths, change]);

  const save = (next: string[]) => {
    latest.current = next;
    if (value === null) pending.current = next;
    else change(JSON.stringify(next));
  };

  return {
    paths,
    add: (added) => save(addToTray(latest.current, added)),
    remove: (removed) => save(latest.current.filter((path) => path !== removed)),
    clear: () => save([]),
    error,
  };
}
