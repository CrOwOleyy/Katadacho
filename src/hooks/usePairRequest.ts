import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useState } from "react";
import { ipc } from "../lib/ipc";
import type { PairRequest } from "../lib/types/phone";

/** The PC gives up waiting for an answer after this long, so the question is withdrawn too. */
const ANSWER_WINDOW_MS = 60_000;

/**
 * A phone that asks to be paired. One request is shown at a time. Answering, or letting the time run out,
 * closes it.
 */
export function usePairRequest() {
  const [request, setRequest] = useState<PairRequest | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;
    listen<PairRequest>("phone-pair-request", (event) => {
      setError(null);
      setRequest(event.payload);
    })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch((reason: unknown) => console.error("phone-pair-request listener failed", reason));
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const requestId = request?.id;
  useEffect(() => {
    if (requestId === undefined) return;
    const timer = window.setTimeout(() => setRequest(null), ANSWER_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [requestId]);

  const answer = useCallback(
    async (allow: boolean) => {
      if (!request) return;
      try {
        const delivered = await ipc.phoneAnswerPairing(request.id, allow);
        if (!delivered) setError("The request expired");
        setRequest(null);
      } catch (reason) {
        setError(String(reason));
      }
    },
    [request],
  );

  return { request, answer, error };
}
