const KB = 1024;
const MB = KB * 1024;
const GB = MB * 1024;

/** A file size for people: 340 B, 12 KB, 4.2 MB, 1.5 GB. */
export function formatSize(bytes: number): string {
  if (bytes < KB) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / KB)} KB`;
  if (bytes < GB) return `${(bytes / MB).toFixed(1)} MB`;
  return `${(bytes / GB).toFixed(1)} GB`;
}

/** The size limit slider shows megabytes below a gigabyte and gigabytes above. */
export function formatLimit(megabytes: number): string {
  return megabytes >= 1024 ? `${Number((megabytes / 1024).toFixed(1))} GB` : `${megabytes} MB`;
}

/** When a phone was last seen, in plain words. */
export function formatLastSeen(lastSeenMs: number | null, nowMs: number): string {
  if (lastSeenMs === null) return "Never connected";
  const seconds = Math.max(0, Math.round((nowMs - lastSeenMs) / 1000));
  if (seconds < 60) return "Seen just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Seen ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Seen ${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `Seen ${days} ${days === 1 ? "day" : "days"} ago`;
}
