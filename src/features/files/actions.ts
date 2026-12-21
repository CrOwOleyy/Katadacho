import type { FileAction, FileInfo } from "../../lib/types/files";

export type DropAction = FileAction | "phone" | "tray";

export function dropActions(paths: string[], infos: (FileInfo | null)[], phone: boolean): DropAction[] {
  const actions: DropAction[] = ["tray", "copyPaths"];
  if (!paths.length || paths.length !== infos.length || infos.some((file) => !file)) return actions;
  actions.push("archive");
  if (infos.some((file) => file?.isFolder)) return actions;
  if (paths.length === 1) {
    if (/\.png$/i.test(paths[0])) actions.push("jpeg");
    if (/\.(jpe?g|bmp)$/i.test(paths[0])) actions.push("png");
  }
  if (phone) actions.push("phone");
  return actions;
}

/** A quick drop before the panel opens should only keep the selection. */
export function dropAction(target: string | undefined): DropAction {
  switch (target) {
    case "archive":
    case "copyPaths":
    case "phone":
    case "png":
    case "jpeg":
      return target;
    default:
      return "tray";
  }
}
