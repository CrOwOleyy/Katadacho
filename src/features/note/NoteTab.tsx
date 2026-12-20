import { NotebookPen } from "lucide-react";
import { useState } from "react";
import { BentoCard } from "../../components/ui/BentoCard";
import { useDocument } from "../../hooks/useDocument";
import { parseTask, toggleTask } from "./tasks";

/** One quick note. Shown as text with checkboxes, and edited as plain text after a click. */
export function NoteTab() {
  const { value, change, error } = useDocument("note");
  const [editing, setEditing] = useState(false);

  return (
    <BentoCard title="Note" icon={<NotebookPen size={14} />}>
      {value !== null &&
        (editing || value === "" ? (
          <textarea
            autoFocus={editing}
            value={value}
            onChange={(event) => {
              setEditing(true);
              change(event.target.value);
            }}
            onFocus={() => setEditing(true)}
            onBlur={() => setEditing(false)}
            aria-label="Note"
            placeholder="Write anything. Start a line with [ ] for a checkbox."
            className="h-72 w-full resize-none rounded-lg bg-white/5 p-3 text-sm leading-relaxed outline-none placeholder:text-white/35 [scrollbar-width:thin]"
          />
        ) : (
          <div className="flex h-72 flex-col overflow-y-auto rounded-lg bg-white/5 p-3 text-sm leading-relaxed [scrollbar-width:thin]">
            {value.split("\n").map((line, index) => {
              const task = parseTask(line);
              const edit = (
                <button
                  type="button"
                  aria-label={task ? `Edit ${task.text}` : undefined}
                  onClick={() => setEditing(true)}
                  className={`min-h-6 min-w-0 flex-1 cursor-text whitespace-pre-wrap break-words text-left ${
                    task?.done ? "text-white/40 line-through" : ""
                  }`}
                >
                  {task ? task.text : line}
                </button>
              );
              return (
                <div key={index} className="flex items-start gap-2">
                  {task && (
                    <input
                      type="checkbox"
                      checked={task.done}
                      aria-label={task.text || "Task"}
                      onChange={() => change(toggleTask(value, index))}
                      className="mt-1.5 accent-[color:var(--accent-color)]"
                    />
                  )}
                  {edit}
                </div>
              );
            })}
            <button type="button" aria-label="Edit the note" onClick={() => setEditing(true)} className="min-h-6 flex-1 cursor-text" />
          </div>
        ))}
      {error && <p className="text-[11px] text-red-400">{error}</p>}
    </BentoCard>
  );
}
