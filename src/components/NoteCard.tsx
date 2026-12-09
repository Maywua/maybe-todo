import { useEffect, useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { PanelStyle } from "../lib/settings";
import { noteTypeLabel } from "../lib/noteTypes";
import type { NoteSummary } from "../types";
import { NoteIcon, SnippetIcon, TodoIcon } from "./icons";

interface Props {
  note: NoteSummary;
  active: boolean;
  panelStyle: PanelStyle;
  showTypeLabel?: boolean;
  onOpen: () => void;
  onCopy: () => void;
}

export default function NoteCard({
  note,
  active,
  panelStyle,
  showTypeLabel = true,
  onOpen,
  onCopy,
}: Props) {
  const title = note.title.trim() || "未命名";
  const content = note.summary.trim();
  const typeLabel = noteTypeLabel(note.type);
  const TypeIcon =
    note.type === "todo"
      ? TodoIcon
      : note.type === "snippet"
        ? SnippetIcon
        : NoteIcon;
  const clickTimer = useRef<number | null>(null);
  const isSnippet = note.type === "snippet";

  useEffect(
    () => () => {
      if (clickTimer.current !== null) {
        window.clearTimeout(clickTimer.current);
        clickTimer.current = null;
      }
    },
    [],
  );

  const clearClickTimer = () => {
    if (clickTimer.current === null) return;
    window.clearTimeout(clickTimer.current);
    clickTimer.current = null;
  };

  const handleClick = () => {
    if (!isSnippet) {
      onOpen();
      return;
    }
    clearClickTimer();
    clickTimer.current = window.setTimeout(() => {
      clickTimer.current = null;
      onCopy();
    }, 280);
  };

  const handleDoubleClick = () => {
    if (!isSnippet) return;
    clearClickTimer();
    onOpen();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!isSnippet) return;
    if (event.key === "Enter" && event.shiftKey) {
      event.preventDefault();
      clearClickTimer();
      onOpen();
    }
  };
  const isWindow = panelStyle === "window";
  const animationClass = isWindow
    ? "note-flip"
    : `note-swap ${
        panelStyle === "drawer"
          ? "note-swap-horizontal"
          : "note-swap-vertical"
      }`;
  const frontClass = isWindow ? "note-flip-front" : "note-swap-front";
  const backClass = isWindow ? "note-flip-back" : "note-swap-back";
  const faceShape = isWindow
    ? "rounded-2xl border border-[var(--note-edge)]"
    : "";

  return (
    <li
      className={`note-stack relative isolate ${
        active ? "is-active" : ""
      }`}
    >
      <span
        aria-hidden="true"
        className="note-stack-layer absolute inset-0 rounded-2xl border border-[var(--note-edge)]"
      />
      <div className="note-stack-card relative z-10">
        <div
          className={`${animationClass} ${active ? "is-active" : ""}`}
        >
          <button
            type="button"
            onClick={handleClick}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            aria-label={
              isSnippet
                ? `${title}，单击复制内容，双击或 Shift+Enter 编辑`
                : title
            }
            title={
              isSnippet
                ? "单击复制内容，双击编辑"
                : title
            }
            className={`${frontClass} ${faceShape} block w-full cursor-pointer bg-(--note-bg) p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50`}
          >
            <span className="line-clamp-2 block text-[16px] leading-6 px-1.5 pt-2 pb-2 border-(--note-edge)/60">
              {title}
            </span>
            <span className="mt-1 line-clamp-5 block min-h-10 whitespace-pre-line text-[13px] leading-6 px-1.5 pt-2 pb-2 text-ink/60">
              {content}
            </span>
            {showTypeLabel && (
              <span className="p-1 flex justify-start">
                <span className="flex items-center gap-1.5 rounded-2xl border border-ink/10 px-3 py-1 text-[10.5px] leading-4 text-ink/45">
                  <TypeIcon className="size-3.5" />
                  {typeLabel}
                </span>
              </span>
            )}
          </button>

          <div
            aria-hidden="true"
            className={`${backClass} ${faceShape} pointer-events-none absolute inset-0 flex flex-col justify-between overflow-hidden bg-[var(--note-window)] p-4`}
          >
            <span className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.16em] text-ink/45">
              <span className="size-1.5 rounded-full bg-[var(--note-edge)]" />
              编辑中
            </span>
            <span className="line-clamp-3 text-[15px] font-medium leading-6">
              {title}
            </span>
          </div>
        </div>
      </div>
    </li>
  );
}
