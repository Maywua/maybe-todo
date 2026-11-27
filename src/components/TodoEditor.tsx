import { useEffect, useRef, useState } from "react";
import type {
  ChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { cutGraphemes, graphemeLength } from "../lib/format";
import type { TodoItem } from "../types";
import {
  TODO_MAX_ITEMS,
  TODO_MAX_TEXT,
  newTodoItem,
  todoProgress,
} from "../todo/model";

interface Props {
  initialItems: TodoItem[];
  locked: boolean;
  onChange: (items: TodoItem[], immediate?: boolean) => void;
  onToast: (message: string) => void;
}

interface FocusRequest {
  id: string;
  atEnd: boolean;
}

export default function TodoEditor({
  initialItems,
  locked,
  onChange,
  onToast,
}: Props) {
  const [rows, setRows] = useState<TodoItem[]>(() =>
    initialItems.length > 0 ? initialItems : [newTodoItem()],
  );
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const focusRequest = useRef<FocusRequest | null>(null);

  useEffect(() => {
    const request = focusRequest.current;
    if (!request) return;
    focusRequest.current = null;
    const input = inputs.current.get(request.id);
    if (!input) return;
    input.focus();
    if (request.atEnd) {
      const end = input.value.length;
      input.setSelectionRange(end, end);
    }
  }, [rows]);

  const update = (next: TodoItem[], immediate = false) => {
    setRows(next);
    onChange(next, immediate);
  };

  const requestFocus = (id: string, atEnd = false) => {
    focusRequest.current = { id, atEnd };
  };

  const canAdd = () => {
    if (locked) return false;
    if (rows.length >= TODO_MAX_ITEMS) {
      onToast(`最多添加 ${TODO_MAX_ITEMS} 个子项`);
      return false;
    }
    return true;
  };

  const handleTextChange = (index: number, event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.currentTarget.value;
    let text = raw;
    if (graphemeLength(raw) > TODO_MAX_TEXT) {
      text = cutGraphemes(raw, TODO_MAX_TEXT);
      onToast(`每条待办最多 ${TODO_MAX_TEXT} 个字符`);
    }
    const next = rows.map((item, position) =>
      position === index ? { ...item, text } : item,
    );
    update(next);
  };

  const toggleDone = (index: number) => {
    if (locked) return;
    const target = rows[index];
    if (!target || target.text.trim() === "") return;
    const done = !target.done;
    const next = rows.map((item, position) =>
      position === index
        ? { ...item, done, doneAt: done ? Date.now() : null }
        : item,
    );
    update(next, true);
  };

  const insertAfter = (index: number) => {
    if (!canAdd()) return;
    const item = newTodoItem();
    const next = [...rows.slice(0, index + 1), item, ...rows.slice(index + 1)];
    requestFocus(item.id);
    update(next);
  };

  const removeRow = (index: number) => {
    if (locked) return;
    if (rows.length === 1) {
      const item = newTodoItem();
      requestFocus(item.id);
      update([item]);
      return;
    }
    const target = rows[index];
    if (!target) return;
    const next = rows.filter((_, position) => position !== index);
    const focusIndex = index > 0 ? index - 1 : 0;
    const focusItem = next[focusIndex] ?? next[0];
    if (focusItem) requestFocus(focusItem.id, index > 0);
    update(next);
  };

  const handleKeyDown = (
    index: number,
    event: ReactKeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      insertAfter(index);
      return;
    }
    if (event.key === "Backspace" && event.currentTarget.value === "") {
      if (rows.length <= 1) return;
      event.preventDefault();
      removeRow(index);
    }
  };

  const progress = todoProgress(rows);
  const progressPercent =
    progress.total > 0 ? (progress.done / progress.total) * 100 : 0;

  return (
    <section className="todo-editor" aria-label="待办清单">
      {progress.total > 0 && (
        <div className="todo-progress" aria-live="polite">
          <span className="todo-progress-label">
            {progress.allDone
              ? "已完成"
              : `${progress.done}/${progress.total} 已完成`}
          </span>
          <span className="todo-progress-track" aria-hidden="true">
            <span
              className="todo-progress-bar"
              style={{ width: `${progressPercent}%` }}
            />
          </span>
        </div>
      )}

      <ul className="todo-list">
        {rows.map((item, index) => {
          const done = item.done;
          const blank = item.text.trim() === "";
          return (
            <li
              key={item.id}
              className={`todo-row ${done ? "is-done" : ""}`}
            >
              <input
                type="checkbox"
                className="todo-checkbox"
                checked={done}
                disabled={locked || blank}
                onChange={() => toggleDone(index)}
                aria-label={
                  blank
                    ? `第 ${index + 1} 项待办`
                    : `${done ? "取消完成" : "标记完成"}：${item.text}`
                }
              />
              <input
                ref={(node) => {
                  if (node) inputs.current.set(item.id, node);
                  else inputs.current.delete(item.id);
                }}
                type="text"
                value={item.text}
                disabled={locked}
                onChange={(event) => handleTextChange(index, event)}
                onKeyDown={(event) => handleKeyDown(index, event)}
                placeholder={index === 0 ? "添加一项待办…" : "添加一项…"}
                aria-label={`第 ${index + 1} 项待办内容`}
                className="todo-input"
                spellCheck={false}
              />
              {!locked && (
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => removeRow(index)}
                  aria-label={blank ? `删除第 ${index + 1} 行` : `删除：${item.text}`}
                  className="todo-delete"
                >
                  <svg
                    viewBox="0 0 16 16"
                    className="size-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M4 4l8 8M12 4l-8 8" />
                  </svg>
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {!locked && (
        <button
          type="button"
          onClick={() => insertAfter(rows.length - 1)}
          className="todo-add"
        >
          <span aria-hidden="true">+</span>
          添加任务
        </button>
      )}
    </section>
  );
}
