import { useMemo } from "react";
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

  const save = (next: string[]) => {
    if (value !== null) change(JSON.stringify(next));
  };

  return {
    paths,
    add: (added) => save(addToTray(paths, added)),
    remove: (removed) => save(paths.filter((path) => path !== removed)),
    clear: () => save([]),
    error,
  };
}
