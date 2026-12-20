import type { NotificationKind } from "./settings";

export interface NotificationToast {
  kind: NotificationKind;
  id: number;
  appName: string;
  title: string;
  body: string;
  createdMs: number;
}

export type NotificationAccess = "allowed" | "denied" | "unspecified";
