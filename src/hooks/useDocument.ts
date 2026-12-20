import { useCallback, useEffect, useRef, useState } from "react";
import { ipc } from "../lib/ipc";

const SAVE_DEBOUNCE_MS = 400;

/**
 * A text kept by the PC under `name`. `value` stays null until it is loaded, so nothing can be written over a text
 * that was never read. Changes are saved after a short pause, and at once when the component goes away.
 */
export function useDocument(name: string) {
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unsaved = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const text = unsaved.current;
    if (text === null) return;
    unsaved.current = null;
    ipc
      .saveDocument(name, text)
      .then(() => setError(null))
      .catch((reason: unknown) => {
        // Keep it for the next try, unless something newer was typed meanwhile.
        unsaved.current ??= text;
        setError(String(reason));
      });
  }, [name]);

  useEffect(() => {
    let active = true;
    ipc
      .getDocument(name)
      .then((text) => active && setValue(text ?? ""))
      .catch((reason: unknown) => active && setError(String(reason)));
    return () => {
      active = false;
      flush();
    };
  }, [name, flush]);

  const change = useCallback(
    (text: string) => {
      setValue(text);
      unsaved.current = text;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_DEBOUNCE_MS);
    },
    [flush],
  );

  return { value, change, error };
}
