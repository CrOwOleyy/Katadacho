import { expect, it } from "vitest";
import type { T3Status, T3Thread } from "../../lib/types/t3code";
import { news } from "./news";

const thread = (id: string, status: T3Status, event = "1"): T3Thread => ({ id, status, event, title: id, project: "", updatedAt: "" });

it("announces only what changed", () => {
  const ids = (previous: T3Thread[] | null, next: T3Thread[]) => news(previous, next).map((item) => item.id);

  expect(ids(null, [thread("a", "done")])).toEqual([]);
  expect(ids([thread("a", "working")], [thread("a", "done")])).toEqual(["a"]);
  expect(ids([thread("a", "done")], [thread("a", "done")])).toEqual([]);
  expect(ids([thread("a", "done")], [thread("a", "working", "2")])).toEqual([]);
  // A run that started and ended between two readings.
  expect(ids([thread("a", "done")], [thread("a", "done", "2")])).toEqual(["a"]);
  // Two requests in a row.
  expect(ids([thread("a", "approval")], [thread("a", "approval", "2")])).toEqual(["a"]);
  expect(ids([], [thread("a", "done"), thread("b", "input")])).toEqual(["b"]);
});
