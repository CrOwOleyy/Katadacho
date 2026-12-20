import { openUrl } from "@tauri-apps/plugin-opener";
import { MessageCircle, Plus, SendHorizontal, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Chat } from "../../hooks/useChat";

/** Chat with Claude, with the account of the Claude Code CLI installed on this PC. */
export function ChatTab({ chat }: { chat: Chat }) {
  const { messages, answering, error } = chat;
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, error]);

  const send = () => {
    const text = draft.trim();
    if (!text || answering) return;
    setDraft("");
    chat.send(text);
  };

  return (
    <div className="flex h-[396px] flex-col gap-2">
      <div
        aria-live="polite"
        aria-busy={answering}
        className="flex min-h-0 flex-1 select-text flex-col gap-2 overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-sm leading-relaxed [scrollbar-width:thin]"
      >
        {messages.length === 0 && (
          <div className="m-auto flex max-w-80 flex-col items-center gap-2 text-center text-xs text-white/50">
            <MessageCircle size={26} className="text-white/35" />
            Ask Claude anything. It uses your Claude Code account, and it cannot see your files or your screen here.
          </div>
        )}
        {messages.map((message, index) =>
          message.from === "user" ? (
            <p key={index} className="max-w-[80%] self-end whitespace-pre-wrap break-words rounded-2xl bg-[color:var(--accent-color)]/25 px-3 py-1.5">
              {message.text}
            </p>
          ) : (
            <div
              key={index}
              className="max-w-full break-words [&_a]:underline [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1 [&_code]:font-mono [&_code]:text-xs [&_li]:ml-5 [&_ol]:list-decimal [&_p+p]:mt-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-white/5 [&_pre]:p-3 [&_ul]:list-disc"
            >
              {message.text ? (
                <Markdown
                  remarkPlugins={[remarkGfm]}
                  // Images would be downloaded from anywhere; links open in the browser, not in the island.
                  disallowedElements={["img"]}
                  components={{
                    a: ({ href, children }) => (
                      <a
                        href={href}
                        onClick={(event) => {
                          event.preventDefault();
                          if (href) openUrl(href).catch((reason: unknown) => console.error("link failed", reason));
                        }}
                      >
                        {children}
                      </a>
                    ),
                  }}
                >
                  {message.text}
                </Markdown>
              ) : (
                <span className="text-white/45">Thinking…</span>
              )}
            </div>
          ),
        )}
        {error && <p className="select-text text-xs text-red-400">{error}</p>}
        <div ref={end} />
      </div>

      <div className="flex shrink-0 items-end gap-2">
        {messages.length > 0 && (
          <button type="button" aria-label="New conversation" title="New conversation" onClick={chat.restart} className="rounded-xl bg-white/8 p-2.5 text-white/70 hover:bg-white/12 hover:text-white">
            <Plus size={16} />
          </button>
        )}
        <textarea
          autoFocus
          rows={1}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send();
            }
          }}
          aria-label="Message to Claude"
          placeholder="Message Claude"
          className="field-sizing-content max-h-28 min-w-0 flex-1 resize-none rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/35 focus:border-[color:var(--accent-color)]"
        />
        {answering ? (
          <button type="button" aria-label="Stop the answer" onClick={chat.stop} className="rounded-xl bg-white p-2.5 text-black">
            <Square size={16} className="fill-current" />
          </button>
        ) : (
          <button type="button" aria-label="Send" disabled={!draft.trim()} onClick={send} className="rounded-xl bg-[color:var(--accent-color)] p-2.5 text-black disabled:opacity-40">
            <SendHorizontal size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
