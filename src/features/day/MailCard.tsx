import { Mail, Unplug } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { ipc } from "../../lib/ipc";
import { useSettings } from "../../store/SettingsContext";
import { guessServer } from "./mailServer";

const REFRESH_MS = 5 * 60_000;
const field =
  "min-w-0 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs outline-none placeholder:text-white/35 focus:border-[color:var(--accent-color)]";

function MailForm({ onConnected }: { onConnected: (address: string, server: string, count: number) => void }) {
  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  /** Null while the guess from the address is good enough. */
  const [typedServer, setTypedServer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const server = (typedServer ?? guessServer(address)).trim();

  const connect = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const count = await ipc.connectMail(server, address.trim(), password);
      onConnected(address.trim(), server, count);
    } catch (reason) {
      setError(String(reason));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void connect(event)} className="flex flex-col gap-2">
      <input type="email" required value={address} onChange={(event) => setAddress(event.target.value)} aria-label="Mail address" placeholder="Mail address" className={field} />
      <input type="password" required autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} aria-label="App password" placeholder="App password" className={field} />
      <input type="text" required value={typedServer ?? server} onChange={(event) => setTypedServer(event.target.value)} aria-label="IMAP server" placeholder="IMAP server" className={field} />
      <button type="submit" disabled={busy} className="self-start rounded-lg bg-white/8 px-3 py-1 text-xs text-white/70 hover:bg-white/12 hover:text-white disabled:opacity-50">
        {busy ? "Connecting…" : "Connect"}
      </button>
      {error && <p className="text-[11px] text-red-400">{error}</p>}
      <p className="text-[10px] leading-snug text-white/35">
        Use an app password from your mail account, not your usual one. It is kept by Windows. Only the number of unread
        messages is read. Outlook.com does not accept this kind of sign-in.
      </p>
    </form>
  );
}

/** Number of unread messages. */
export function MailCard() {
  const { settings, update } = useSettings();
  const { address, server } = settings.mail;
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // shortcut: counted while the Day tab is open, move it up if the pill should show the number one day.
  useEffect(() => {
    if (!address) return;
    let active = true;
    const load = () =>
      ipc.countUnreadMail(server, address).then(
        (unread) => {
          if (!active) return;
          setCount(unread);
          setError(null);
        },
        (reason: unknown) => active && setError(String(reason)),
      );
    void load();
    const id = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [address, server]);

  const disconnect = async () => {
    try {
      await ipc.disconnectMail(address);
      update((s) => ({ ...s, mail: { address: "", server: "" } }));
      setCount(null);
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  };

  return (
    <BentoCard title="Mail" icon={<Mail size={14} />}>
      {address ? (
        <div className="flex items-center gap-3">
          <span className="text-3xl font-semibold">{count ?? "…"}</span>
          <div className="min-w-0 flex-1">
            <p className="text-xs">{count === 1 ? "unread message" : "unread messages"}</p>
            <p className="truncate text-[11px] text-white/45">{address}</p>
          </div>
          <button type="button" aria-label="Disconnect the mailbox" title="Disconnect" onClick={() => void disconnect()} className="rounded-md p-1.5 text-white/45 hover:bg-white/10 hover:text-white">
            <Unplug size={14} />
          </button>
        </div>
      ) : (
        <MailForm
          onConnected={(connected, imap, unread) => {
            setCount(unread);
            update((s) => ({ ...s, mail: { address: connected, server: imap } }));
          }}
        />
      )}
      {error && <p className="text-[11px] text-red-400">{error}</p>}
    </BentoCard>
  );
}
