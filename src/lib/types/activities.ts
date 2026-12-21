export interface LiveActivity {
  id: number;
  kind: "archive" | "convert" | "receive" | "send" | "update" | "installUpdate" | "download" | "build" | "install";
  tool: string | null;
  bytes: number | null;
  total: number | null;
  elapsedSeconds: number;
}
