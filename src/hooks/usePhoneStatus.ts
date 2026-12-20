import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useState } from "react";
import { ipc } from "../lib/ipc";
import type { PhoneStatus } from "../lib/types/phone";

/** The state of the phone link, read again whenever the PC says it changed. */
export function usePhoneStatus() {
  const [status, setStatus] = useState<PhoneStatus | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await ipc.phoneStatus());
    } catch (reason) {
      console.error("phone status failed", reason);
    }
  }, []);

  useEffect(() => {
    void refresh();
    let unlisten: (() => void) | undefined;
    let active = true;
    listen("phone-changed", () => void refresh())
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch((reason: unknown) => console.error("phone-changed listener failed", reason));
    return () => {
      active = false;
      unlisten?.();
    };
  }, [refresh]);

  return { status, refresh };
}
