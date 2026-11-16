import { useEffect } from "react";
import type {
  InlineMark,
  InlineSelectionRect,
} from "../editor/BlockEditor";

const ITEMS: Array<{
  mark: InlineMark;
  label: string;
  shortcut: string;
  glyphClass: string;
}> = [
  { mark: "bold", label: "粗体", shortcut: "Ctrl+B", glyphClass: "font-bold" },
  { mark: "italic", label: "斜体", shortcut: "Ctrl+I", glyphClass: "italic" },
  {
    mark: "underline",
    label: "下划线",
    shortcut: "Ctrl+U",
    glyphClass: "underline underline-offset-2",
  },
  {
    mark: "strike",
    label: "删除线",
    shortcut: "",
    glyphClass: "line-through",
  },
];

interface Props {
  rect: InlineSelectionRect;
  activeMarks: InlineMark[];
  onToggle: (mark: InlineMark) => void;
  onDismiss: () => void;
}

export default function InlineToolbar({
  rect,
  activeMarks,
  onToggle,
  onDismiss,
}: Props) {
  useEffect(() => {
    const dismiss = () => onDismiss();
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [onDismiss]);

  const half = 86;
  const center = rect.left + rect.width / 2;
  const left = Math.min(
    Math.max(center, half + 8),
    window.innerWidth - half - 8,
  );
  const top =
    rect.top >= 56 ? rect.top - 46 : rect.top + rect.height + 10;

  return (
    <div
      role="toolbar"
      aria-label="行内格式"
      onMouseDown={(event) => event.preventDefault()}
      className="fixed z-[70] flex items-center gap-0.5 rounded-xl border border-[var(--note-edge)] bg-[var(--note-window)] p-1 text-ink shadow-[0_16px_40px_-16px_rgba(27,26,22,0.55)]"
      style={{ left, top, transform: "translateX(-50%)" }}
    >
      {ITEMS.map((item) => {
        const active = activeMarks.includes(item.mark);
        return (
          <button
            key={item.mark}
            type="button"
            aria-label={item.label}
            aria-pressed={active}
            title={item.shortcut ? `${item.label} · ${item.shortcut}` : item.label}
            onClick={() => onToggle(item.mark)}
            className={`grid size-8 cursor-pointer place-items-center rounded-lg text-[13px] transition ${
              active
                ? "bg-(--theme-dark) text-[var(--theme-on-dark)]"
                : "text-ink/70 hover:bg-ink/5 hover:text-ink"
            }`}
          >
            <span className={item.glyphClass}>
              {item.mark === "strike" ? "S" : item.mark[0].toUpperCase()}
            </span>
          </button>
        );
      })}
    </div>
  );
}
