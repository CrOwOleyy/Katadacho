import { describe, expect, it } from "vitest";
import { eventsOn, monthGrid, readEvents } from "./calendar";

const ics = (...events: string[]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:test", ...events.map((e) => `BEGIN:VEVENT\n${e}\nEND:VEVENT`), "END:VCALENDAR"]
    .join("\n")
    .replace(/\n/g, "\r\n");

const from = new Date("2026-03-02T00:00:00Z");
const to = new Date("2026-03-30T00:00:00Z");
const starts = (text: string) => readEvents(text, from, to).map((event) => event.start.toISOString());

describe("calendar", () => {
  it("repeats events and applies the changes made to one date", () => {
    const text = ics(
      "UID:a\nSUMMARY:Standup\nDTSTART:20250106T090000Z\nDTEND:20250106T091500Z\nRRULE:FREQ=WEEKLY\nEXDATE:20260309T090000Z",
      "UID:a\nSUMMARY:Standup (late)\nRECURRENCE-ID:20260316T090000Z\nDTSTART:20260316T110000Z\nDTEND:20260316T111500Z",
      "UID:a\nSTATUS:CANCELLED\nSUMMARY:Standup\nRECURRENCE-ID:20260323T090000Z\nDTSTART:20260323T090000Z\nDTEND:20260323T091500Z",
    );
    expect(starts(text)).toEqual(["2026-03-02T09:00:00.000Z", "2026-03-16T11:00:00.000Z"]);
  });

  it("shows an occurrence moved into the period", () => {
    const text = ics(
      "UID:b\nSUMMARY:Review\nDTSTART:20260401T090000Z\nDTEND:20260401T100000Z\nRRULE:FREQ=MONTHLY",
      "UID:b\nSUMMARY:Review\nRECURRENCE-ID:20260401T090000Z\nDTSTART:20260327T090000Z\nDTEND:20260327T100000Z",
    );
    expect(starts(text)).toEqual(["2026-03-27T09:00:00.000Z"]);
  });

  it("uses the time zone written in the file", () => {
    const zone =
      "BEGIN:VTIMEZONE\r\nTZID:Test/Plus5\r\nBEGIN:STANDARD\r\nDTSTART:19700101T000000\r\nTZOFFSETFROM:+0500\r\nTZOFFSETTO:+0500\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n";
    const text = ics("UID:c\nSUMMARY:Call\nDTSTART;TZID=Test/Plus5:20260310T120000\nDTEND;TZID=Test/Plus5:20260310T130000");
    expect(starts(text.replace("BEGIN:VEVENT", `${zone}BEGIN:VEVENT`))).toEqual(["2026-03-10T07:00:00.000Z"]);
  });

  it("puts all-day events on each of their days only", () => {
    const events = readEvents(ics("UID:d\nSUMMARY:Trip\nDTSTART;VALUE=DATE:20260310\nDTEND;VALUE=DATE:20260312"), from, to);
    const on = (day: number) => eventsOn(events, new Date(2026, 2, day)).length;
    expect(events[0].allDay).toBe(true);
    expect([on(9), on(10), on(11), on(12)]).toEqual([0, 1, 1, 0]);
  });

  it("starts months on a Monday", () => {
    const days = monthGrid(new Date(2026, 2, 15));
    expect(days[0]).toEqual(new Date(2026, 1, 23));
    expect(days).toHaveLength(42);
  });
});
