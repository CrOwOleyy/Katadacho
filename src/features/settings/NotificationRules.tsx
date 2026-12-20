import type { NotificationKind, NotificationRule } from "../../lib/types/settings";
import { useSettings } from "../../store/SettingsContext";

const KINDS: { id: NotificationKind; label: string }[] = [
  { id: "system", label: "Apps of this PC" },
  { id: "claude", label: "Claude and T3 Code" },
  { id: "calendar", label: "Calendar" },
  { id: "phone", label: "Phone" },
  { id: "updates", label: "Updates" },
];

const COLUMNS: { id: keyof NotificationRule; label: string }[] = [
  { id: "show", label: "Show" },
  { id: "sound", label: "Sound" },
  { id: "duringFocus", label: "In focus" },
  { id: "duringGames", label: "In games" },
];

/** What each kind of notification may do. */
export function NotificationRules() {
  const { settings, update } = useSettings();
  const { rules } = settings.notifications;

  const change = (kind: NotificationKind, patch: Partial<NotificationRule>) =>
    update((s) => ({
      ...s,
      notifications: {
        ...s.notifications,
        rules: { ...s.notifications.rules, [kind]: { ...s.notifications.rules[kind], ...patch } },
      },
    }));

  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-[10px] text-white/45">
          <th scope="col" className="text-left font-normal">
            Kind
          </th>
          {COLUMNS.map((column) => (
            <th key={column.id} scope="col" className="w-14 pb-1 font-normal">
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {KINDS.map((kind) => (
          <tr key={kind.id}>
            <th scope="row" className="py-1 text-left font-normal">
              {kind.label}
            </th>
            {COLUMNS.map((column) => (
              <td key={column.id} className="text-center">
                <input
                  type="checkbox"
                  aria-label={`${kind.label}: ${column.label}`}
                  checked={rules[kind.id][column.id]}
                  disabled={column.id !== "show" && !rules[kind.id].show}
                  onChange={(event) => change(kind.id, { [column.id]: event.target.checked })}
                  className="accent-[color:var(--accent-color)] disabled:opacity-35"
                />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
