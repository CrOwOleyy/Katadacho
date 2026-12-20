import { Bot, ExternalLink, Unplug } from "lucide-react";
import { useState, type FormEvent } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import type { T3Code } from "../../hooks/useT3Code";
import { ipc } from "../../lib/ipc";
import type { T3Status } from "../../lib/types/t3code";

const STATUS: Record<T3Status, { label: string; dot: string }> = {
  approval: { label: "Needs approval", dot: "bg-amber-300" },
  input: { label: "Needs an answer", dot: "bg-amber-300" },
  working: { label: "Working", dot: "bg-sky-300 motion-safe:animate-pulse" },
  failed: { label: "Failed", dot: "bg-red-400" },
  limited: { label: "Usage limit", dot: "bg-red-400" },
  done: { label: "Done", dot: "bg-emerald-400" },
  idle: { label: "Idle", dot: "bg-white/25" },
};

const button = "flex items-center gap-1.5 rounded-lg bg-white/8 px-3 py-1.5 text-xs text-white/70 hover:bg-white/12 hover:text-white disabled:opacity-50";

function PairForm({ connect }: { connect: T3Code["connect"] }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await connect(code);
    } catch (reason) {
      setError(String(reason));
    }
    setBusy(false);
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-white/60">
        In T3 Code, open Settings, Sharing &amp; access, and create a pairing link. Or run this in a terminal:{" "}
        <code className="select-text rounded bg-white/10 px-1 font-mono">t3 pair --scope orchestration:read</code>
      </p>
      <div className="flex gap-2">
        <input
          type="text"
          required
          autoComplete="off"
          spellCheck={false}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          aria-label="Pairing code or link"
          placeholder="Pairing code or link"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs outline-none placeholder:text-white/35 focus:border-[color:var(--accent-color)]"
        />
        <button type="submit" disabled={busy} className={button}>
          {busy ? "Connecting…" : "Connect"}
        </button>
      </div>
      {error && <p className="text-[11px] text-red-400">{error}</p>}
      <p className="text-[10px] leading-snug text-white/35">
        Katadacho only asks to read: it cannot answer, start or stop an agent. The access lasts 30 days, is kept by
        Windows, and can be ended in T3 Code at any time.
      </p>
    </form>
  );
}

/** Agents run by T3 Code on this PC. */
export function T3CodeTab({ t3code }: { t3code: T3Code }) {
  const { state, error, connect, disconnect } = t3code;
  const [actionError, setActionError] = useState<string | null>(null);
  const run = (action: Promise<void>) => {
    setActionError(null);
    action.catch((reason: unknown) => setActionError(String(reason)));
  };
  const paired = state?.state === "connected" || state?.state === "closed";

  return (
    <BentoCard title="T3 Code" icon={<Bot size={14} />}>
      {state?.state === "unpaired" && <PairForm connect={connect} />}
      {state?.state === "closed" && <p className="text-xs text-white/60">T3 Code is closed.</p>}
      {state?.state === "connected" && state.threads.length === 0 && <p className="text-xs text-white/60">No thread yet.</p>}
      {state?.state === "connected" && state.threads.length > 0 && (
        <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto [scrollbar-width:thin]">
          {state.threads.map((thread) => (
            <li key={thread.id} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2">
              <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${STATUS[thread.status].dot}`} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs">{thread.title}</p>
                <p className="truncate text-[11px] text-white/45">{thread.project}</p>
              </div>
              <span className="shrink-0 text-[11px] text-white/60">{STATUS[thread.status].label}</span>
            </li>
          ))}
        </ul>
      )}
      {paired && (
        <div className="flex gap-2">
          <button type="button" onClick={() => run(ipc.openT3Code())} className={button}>
            <ExternalLink size={13} /> Open T3 Code
          </button>
          <button type="button" onClick={() => run(disconnect())} className={button}>
            <Unplug size={13} /> Disconnect
          </button>
        </div>
      )}
      {(actionError ?? error) && <p className="text-[11px] text-red-400">{actionError ?? error}</p>}
    </BentoCard>
  );
}
