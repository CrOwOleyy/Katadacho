export type T3Status = "approval" | "input" | "working" | "failed" | "limited" | "done" | "idle";

export interface T3Thread {
  id: string;
  title: string;
  project: string;
  status: T3Status;
  /** Changes with each request or run. */
  event: string;
  updatedAt: string;
}

export type T3State =
  | { state: "absent" }
  | { state: "unpaired" }
  | { state: "closed" }
  | { state: "connected"; threads: T3Thread[] };
