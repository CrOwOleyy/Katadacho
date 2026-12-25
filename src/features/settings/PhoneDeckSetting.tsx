import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Toggle } from "../../components/ui/Toggle";
import { ipc } from "../../lib/ipc";
import type { LauncherResult } from "../../lib/types/launcher";
import { MAX_DECK_APPS } from "../../lib/types/settings";
import { useSettings } from "../../store/SettingsContext";
import { SettingRow } from "./SettingRow";

/** The deck: buttons a paired phone can press. The apps behind them are picked here, never by the phone. */
export function PhoneDeckSetting() {
  const { settings, update } = useSettings();
  const { deckEnabled, deckApps } = settings.phone;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LauncherResult[]>([]);

  useEffect(() => {
    if (!query.trim()) return setResults([]);
    let active = true;
    ipc
      .searchLauncher(query)
      .then((found) => active && setResults(found.filter((item) => !deckApps.some((app) => app.path === item.path)).slice(0, 5)))
      .catch(() => active && setResults([]));
    return () => {
      active = false;
    };
  }, [query, deckApps]);

  const setApps = (next: typeof deckApps) => update((s) => ({ ...s, phone: { ...s.phone, deckApps: next } }));

  return (
    <>
      <SettingRow label="Deck" description="Your phones get media, volume and lock buttons, and can start the apps you pick here.">
        <Toggle
          label="Let paired phones use the deck"
          checked={deckEnabled}
          onChange={(next) => update((s) => ({ ...s, phone: { ...s.phone, deckEnabled: next } }))}
        />
      </SettingRow>

      {deckEnabled && (
        <div className="flex flex-col gap-1.5">
          {deckApps.length > 0 && (
            <ul className="flex flex-col gap-1" aria-label="Apps on the deck">
              {deckApps.map((app) => (
                <li key={app.path} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-1">
                  <span className="min-w-0 truncate text-xs">{app.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${app.name} from the deck`}
                    onClick={() => setApps(deckApps.filter((other) => other.path !== app.path))}
                    className="shrink-0 rounded-md p-1 text-white/45 hover:bg-white/10 hover:text-white"
                  >
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {deckApps.length < MAX_DECK_APPS && (
            <>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Add an app to the deck…"
                aria-label="Search an app to add to the deck"
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs outline-none placeholder:text-white/35 focus:border-white/25"
              />
              {results.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => {
                    setApps([...deckApps, { name: item.name, path: item.path }]);
                    setQuery("");
                  }}
                  className="flex items-center gap-2 rounded-lg px-3 py-1 text-left text-xs text-white/70 hover:bg-white/8 hover:text-white"
                >
                  <Plus size={12} className="shrink-0" />
                  <span className="truncate">{item.name}</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </>
  );
}
