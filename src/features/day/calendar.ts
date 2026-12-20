import ICAL from "ical.js";

export interface CalendarEvent {
  /** Unique per occurrence. */
  id: string;
  title: string;
  location: string;
  start: Date;
  end: Date;
  allDay: boolean;
}

/** Stops a broken rule that never reaches the period asked for. */
const MAX_OCCURRENCES = 20_000;

/** Events of an iCal file that touch the period from `from` to `to`, repeated ones included, in order. */
export function readEvents(ics: string, from: Date, to: Date): CalendarEvent[] {
  const calendar = new ICAL.Component(ICAL.parse(ics));
  for (const zone of calendar.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(zone);

  const masters: ICAL.Event[] = [];
  const changed = new Map<string, ICAL.Event[]>();
  for (const component of calendar.getAllSubcomponents("vevent")) {
    const event = new ICAL.Event(component, { exceptions: [] });
    if (event.isRecurrenceException()) changed.set(event.uid, [...(changed.get(event.uid) ?? []), event]);
    else masters.push(event);
  }

  const events: CalendarEvent[] = [];
  const add = (item: ICAL.Event, startTime: ICAL.Time, endTime: ICAL.Time) => {
    const start = startTime.toJSDate();
    const end = endTime.toJSDate();
    const touches = start < to && (end > from || (start >= from && end >= start));
    if (!touches || item.component.getFirstPropertyValue("status") === "CANCELLED") return;
    events.push({
      id: `${item.uid}@${start.getTime()}`,
      title: item.summary || "Busy",
      location: item.location ?? "",
      start,
      end,
      allDay: startTime.isDate,
    });
  };

  for (const event of masters) {
    const exceptions = changed.get(event.uid) ?? [];
    changed.delete(event.uid);
    if (!event.isRecurring()) {
      add(event, event.startDate, event.endDate);
      continue;
    }
    exceptions.forEach((exception) => event.relateException(exception));
    const occurrences = event.iterator();
    for (let i = 0; i < MAX_OCCURRENCES; i++) {
      const next = occurrences.next();
      if (!next || next.toJSDate() >= to) break;
      const { item, startDate, endDate } = event.getOccurrenceDetails(next);
      add(item, startDate, endDate);
    }
    // An occurrence moved from after the period into it is not reached by the loop above.
    for (const exception of exceptions) {
      if (exception.recurrenceId.toJSDate() >= to) add(exception, exception.startDate, exception.endDate);
    }
  }
  // Invitations to one date of a series come without the series.
  for (const event of [...changed.values()].flat()) add(event, event.startDate, event.endDate);

  return events.sort((a, b) => a.start.getTime() - b.start.getTime());
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** The six weeks shown for a month, from a Monday. */
export function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const monday = addDays(first, -((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => addDays(monday, i));
}

export function eventsOn(events: CalendarEvent[], day: Date): CalendarEvent[] {
  const next = addDays(day, 1);
  return events.filter(({ start, end }) => start < next && (end > day || start >= day));
}
