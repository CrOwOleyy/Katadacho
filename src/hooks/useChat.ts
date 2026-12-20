import { useRef, useState } from "react";
import { ipc } from "../lib/ipc";
import { notifyIsland } from "../lib/notifyIsland";

export interface ChatMessage {
  from: "user" | "claude";
  text: string;
}

export interface Chat {
  messages: ChatMessage[];
  answering: boolean;
  error: string | null;
  send: (text: string) => void;
  stop: () => void;
  /** Forgets this conversation and starts another. */
  restart: () => void;
}

/**
 * Conversation with Claude. It lives above the tabs, so an answer goes on while the island is closed; `watched`
 * tells whether the user is looking at it, and a notification is shown otherwise.
 */
export function useChat(watched: boolean): Chat {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [answering, setAnswering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = useRef<string | null>(null);
  /** Changes with each conversation, so that a late answer never lands in the next one. */
  const conversation = useRef(0);
  const isWatched = useRef(watched);
  isWatched.current = watched;

  const send = (text: string) => {
    const mine = conversation.current;
    const current = () => conversation.current === mine;
    let answer = "";
    setMessages((previous) => [...previous, { from: "user", text }, { from: "claude", text: "" }]);
    setAnswering(true);
    setError(null);
    ipc
      .askClaude(text, session.current, (piece) => {
        answer += piece;
        const soFar = answer;
        if (current()) setMessages((previous) => [...previous.slice(0, -1), { from: "claude", text: soFar }]);
      })
      .then(({ sessionId }) => {
        if (!current()) return;
        // A stopped answer has no id: the conversation goes on from the last full one.
        if (!sessionId) return;
        session.current = sessionId;
        if (!isWatched.current) notifyIsland({ kind: "claude", source: "Claude", title: "Claude answered", body: answer });
      })
      .catch((reason: unknown) => {
        if (current()) setError(String(reason));
      })
      .finally(() => {
        if (!current()) return;
        setAnswering(false);
        setMessages((previous) => (previous[previous.length - 1]?.text === "" ? previous.slice(0, -1) : previous));
      });
  };

  const stop = () => {
    ipc.stopClaude().catch((reason: unknown) => setError(String(reason)));
  };

  return {
    messages,
    answering,
    error,
    send,
    stop,
    restart: () => {
      if (answering) stop();
      conversation.current += 1;
      session.current = null;
      setMessages([]);
      setAnswering(false);
      setError(null);
    },
  };
}
