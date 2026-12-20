/** IMAP servers that are not simply `imap.` in front of the domain. */
const SERVERS: Record<string, string> = {
  "googlemail.com": "imap.gmail.com",
  "icloud.com": "imap.mail.me.com",
  "me.com": "imap.mail.me.com",
  "mac.com": "imap.mail.me.com",
};

/** Best guess of the IMAP server for an address. The user can correct it. */
export function guessServer(address: string): string {
  const domain = address.trim().toLowerCase().split("@")[1] ?? "";
  if (!domain) return "";
  if (/^(yahoo|ymail)\./.test(domain)) return "imap.mail.yahoo.com";
  return SERVERS[domain] ?? `imap.${domain}`;
}
