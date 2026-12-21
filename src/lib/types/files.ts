export interface FileInfo {
  isFolder: boolean;
  size: number;
}

export type FileAction = "copyPaths" | "archive" | "png" | "jpeg";
