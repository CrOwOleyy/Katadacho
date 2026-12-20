import { describe, expect, it } from "vitest";
import { formatLastSeen, formatLimit, formatSize } from "./phoneFormat";

describe("formatSize", () => {
  it("picks the unit that keeps the number short", () => {
    expect(formatSize(0)).toBe("0 B");
    expect(formatSize(1023)).toBe("1023 B");
    expect(formatSize(2048)).toBe("2 KB");
    expect(formatSize(4.2 * 1024 * 1024)).toBe("4.2 MB");
    expect(formatSize(1.5 * 1024 * 1024 * 1024)).toBe("1.5 GB");
  });
});

describe("formatLimit", () => {
  it("shows megabytes below a gigabyte and gigabytes above", () => {
    expect(formatLimit(500)).toBe("500 MB");
    expect(formatLimit(1024)).toBe("1 GB");
    expect(formatLimit(2048)).toBe("2 GB");
    expect(formatLimit(1536)).toBe("1.5 GB");
  });
});

describe("formatLastSeen", () => {
  const now = 1_000_000_000;
  it("says when a phone never connected", () => {
    expect(formatLastSeen(null, now)).toBe("Never connected");
  });
  it("counts in the largest unit that fits", () => {
    expect(formatLastSeen(now - 10_000, now)).toBe("Seen just now");
    expect(formatLastSeen(now - 5 * 60_000, now)).toBe("Seen 5 min ago");
    expect(formatLastSeen(now - 3 * 3_600_000, now)).toBe("Seen 3 h ago");
    expect(formatLastSeen(now - 24 * 3_600_000, now)).toBe("Seen 1 day ago");
    expect(formatLastSeen(now - 72 * 3_600_000, now)).toBe("Seen 3 days ago");
  });
  it("does not go negative when the clocks differ", () => {
    expect(formatLastSeen(now + 60_000, now)).toBe("Seen just now");
  });
});
