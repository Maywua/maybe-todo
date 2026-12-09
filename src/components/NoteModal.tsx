import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  createNote,
  setLocked as persistLocked,
  trashNote,
  updateNote,
} from "../lib/repo";
import {
  cutGraphemes,
  formatClock,
  formatRelativeTime,
  graphemeLength,
} from "../lib/format";
import { emptyContent, type Note, type NoteContent, type NoteType, type TodoItem } from "../types";
import type { PanelStyle } from "../lib/settings";
import type { InlineSelectionState } from "../editor/BlockEditor";
import {
  contentFromDocument,
  createEmptyDocument,
  documentFromContent,
  isContentEmpty,
  singleBlockDocument,
} from "../editor/document";
import {
  deriveCompletedAt,
  todoContentFromItems,
  todoItemsFromContent,
} from "../todo/model";
import { PlainBlockEditor } from "../editor/PlainBlockEditor";
import { ArrowLeftIcon, CloseIcon, LockIcon, MenuIcon } from "./icons";
import InlineToolbar from "./InlineToolbar";
import MenuPanel from "./MenuPanel";
import TodoEditor from "./TodoEditor";

type Status = "idle" | "saving" | "saved" | "error";

interface Props {
  mode: "new" | "edit";
  type: NoteType;
  note: Note | null;
  panelStyle?: PanelStyle;
  onClose: () => void;
  onClosing?: () => void;
  onSaved: (note: Note, created: boolean) => void;
  onTrashed: (id: string) => void;
  onToast: (message: string) => void;
}

export default function NoteModal({
  mode,
  type,
  note,
  panelStyle = "card",
  onClose,
  onClosing,
  onSaved,
  onTrashed,
  onToast,
}: Props) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [locked, setLocked] = useState(note?.isLocked ?? false);
  const [savedNote, setSavedNote] = useState<Note | null>(note);
  const [status, setStatus] = useState<Status>(note ? "saved" : "idle");
  const [savedAt, setSavedAt] = useState<number | null>(note?.updatedAt ?? null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [inlineSelection, setInlineSelection] =
    useState<InlineSelectionState | null>(null);

  const savedRef = useRef<Note | null>(note);
  const titleRef = useRef(title);
  const timerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuCloseTimer = useRef<number | null>(null);
  const closingRef = useRef(false);
  const closeTimer = useRef<number | null>(null);
  const editorHostRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<PlainBlockEditor | null>(null);
  const initialDocumentRef = useRef(
    type === "todo"
      ? createEmptyDocument()
      : type === "snippet"
        ? singleBlockDocument(documentFromContent(note?.content))
        : documentFromContent(note?.content),
  );
  const initialTodoItemsRef = useRef(
    type === "todo" ? todoItemsFromContent(note?.content) : [],
  );
  const contentRef = useRef<NoteContent>(
    type === "block" || type === "snippet"
      ? contentFromDocument(initialDocumentRef.current)
      : type === "todo"
        ? todoContentFromItems(initialTodoItemsRef.current)
        : note?.content ?? emptyContent(type),
  );

  useEffect(() => {
    if (type !== "block" && type !== "snippet") return;
    const host = editorHostRef.current;
    if (!host) return;
    const editor = new PlainBlockEditor({
      initialDocument: initialDocumentRef.current,
      readOnly: locked,
      singleBlock: type === "snippet",
      onChange: (document) => {
        const content = contentFromDocument(document);
        contentRef.current = content;
        if (closingRef.current || locked) return;
        setStatus("saving");
        setError(null);
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
        }
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          void persist(titleRef.current, content);
        }, 500);
      },
    });
    editorRef.current = editor;
    editor.mount(host);
    editor.setSelectionListener((state) => {
      setInlineSelection(state.rect ? state : null);
    });
    return () => {
      editor.setSelectionListener(null);
      editor.destroy();
      editorRef.current = null;
      setInlineSelection(null);
    };
  }, [note?.id, type]);

  useEffect(() => {
    editorRef.current?.setReadOnly(locked);
  }, [locked]);

  const persistNow = useCallback(
    async (
      nextTitle: string,
      nextContent: NoteContent,
    ): Promise<boolean> => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const normalized = nextTitle.trim();
      const current = savedRef.current;
      const nextCompletedAt =
        type === "todo"
          ? deriveCompletedAt(
              todoItemsFromContent(nextContent),
              current?.completedAt ?? null,
            )
          : (current?.completedAt ?? null);

      if (!current && normalized === "" && isContentEmpty(nextContent)) {
        setStatus("idle");
        setError(null);
        return true;
      }
      const contentChanged =
        !current ||
        JSON.stringify(current.content) !== JSON.stringify(nextContent);
      const completedChanged = current
        ? current.completedAt !== nextCompletedAt
        : false;
      if (
        current &&
        normalized === current.title &&
        !contentChanged &&
        !completedChanged
      ) {
        setStatus("saved");
        setError(null);
        return true;
      }

      setStatus("saving");
      setError(null);
      try {
        const saved = current
          ? await updateNote({
            id: current.id,
            title: normalized,
            content: nextContent,
            completedAt: nextCompletedAt,
          })
          : await createNote({
            type,
            title: normalized,
            content: nextContent,
            completedAt: nextCompletedAt,
          });
        const created = !current;
        savedRef.current = saved;
        contentRef.current = saved.content;
        setSavedNote(saved);
        setSavedAt(saved.updatedAt);
        setStatus("saved");
        onSaved(saved, created);
        return true;
      } catch (caught) {
        setStatus("error");
        setError(caught instanceof Error ? caught.message : String(caught));
        return false;
      }
    },
    [onSaved, type],
  );

  const chainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const persist = useCallback(
    (nextTitle: string, nextContent: NoteContent): Promise<boolean> => {
      const run = chainRef.current.then(
        () => persistNow(nextTitle, nextContent),
        () => persistNow(nextTitle, nextContent),
      );
      chainRef.current = run;
      return run;
    },
    [persistNow],
  );

  const handleTodoChange = useCallback(
    (items: TodoItem[], immediate = false) => {
      const content = todoContentFromItems(items);
      contentRef.current = content;
      if (closingRef.current || locked) return;

      setStatus("saving");
      setError(null);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (immediate) {
        void persist(titleRef.current, content);
        return;
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void persist(titleRef.current, content);
      }, 500);
    },
    [locked, persist],
  );

  const close = useCallback(async () => {
    if (closingRef.current) return;
    setInlineSelection(null);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const document = editorRef.current?.getDocument();
    if (document) contentRef.current = contentFromDocument(document);
    const ok = await persist(titleRef.current, contentRef.current);
    if (!ok || closingRef.current) return;
    closingRef.current = true;
    onClosing?.();
    setMenuOpen(false);
    setClosing(true);
    closeTimer.current = window.setTimeout(() => onClose(), 180);
  }, [onClose, onClosing, persist]);

  const handleTitleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.value;
    const clipped = cutGraphemes(value, 30);
    if (clipped !== value) onToast("标题最多 30 个字符");
    setTitle(clipped);
    titleRef.current = clipped;
    if (locked) return;

    setStatus("saving");
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void persist(clipped, contentRef.current);
    }, 500);
  };

  const handleLock = async () => {
    setMenuOpen(false);
    const current = savedRef.current;
    if (!current) return;

    if (!locked) {
      const document = editorRef.current?.getDocument();
      if (document) contentRef.current = contentFromDocument(document);
      const ok = await persist(titleRef.current, contentRef.current);
      if (!ok) return;
    }

    const target = savedRef.current;
    if (!target) return;
    try {
      const lockedSummary = await persistLocked(target.id, !locked);
      const updated: Note = { ...target, isLocked: lockedSummary.isLocked };
      savedRef.current = updated;
      setSavedNote(updated);
      setLocked(!locked);
      onSaved(updated, false);
    } catch (caught) {
      onToast("锁定失败，请重试");
      setError(caught instanceof Error ? caught.message : null);
    }
  };

  const handleDelete = async () => {
    if (closingRef.current) return;
    const current = savedRef.current;
    if (!current) return;
    setMenuOpen(false);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    try {
      await trashNote(current.id);
      closingRef.current = true;
      onClosing?.();
      setClosing(true);
      closeTimer.current = window.setTimeout(() => onTrashed(current.id), 180);
    } catch {
      onToast("删除失败，请重试");
    }
  };

  const clearMenuClose = () => {
    if (menuCloseTimer.current !== null) {
      window.clearTimeout(menuCloseTimer.current);
      menuCloseTimer.current = null;
    }
  };

  const openMenu = () => {
    if (closingRef.current) return;
    clearMenuClose();
    setMenuOpen(true);
  };

  const closeMenuSoon = () => {
    clearMenuClose();
    menuCloseTimer.current = window.setTimeout(() => {
      menuCloseTimer.current = null;
      setMenuOpen(false);
    }, 160);
  };

  useEffect(
    () => () => {
      if (menuCloseTimer.current !== null) {
        window.clearTimeout(menuCloseTimer.current);
      }
      if (closeTimer.current !== null) {
        window.clearTimeout(closeTimer.current);
      }
    },
    [],
  );

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (menuOpen) {
        setMenuOpen(false);
        return;
      }
      event.preventDefault();
      void close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close, menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [menuOpen]);

  const handleDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const nodes = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (!nodes || nodes.length === 0) return;
    const focusable = Array.from(nodes).filter(
      (node) => node.offsetParent !== null,
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const count = graphemeLength(title);
  const showMenu = savedNote !== null;
  const isCard = panelStyle === "card";
  const isDrawer = panelStyle === "drawer";
  const overlayPosition = isCard
    ? "items-end justify-center p-0"
    : isDrawer
      ? "items-stretch justify-end p-0"
      : "items-center justify-center p-4";
  const dialogShape = isCard
    ? "h-[80vh] w-full max-w-[640px] rounded-t-3xl border-b-0"
    : isDrawer
      ? "h-full max-h-none w-full max-w-[640px] rounded-l-3xl border-r-0"
      : "h-[80vh] w-full max-w-[640px] rounded-3xl";
  const dialogAnimation = closing
    ? isCard
      ? "animate-sheet-out"
      : isDrawer
        ? "animate-drawer-out"
        : "animate-window-flip-out"
    : isCard
      ? "animate-sheet-in"
      : isDrawer
        ? "animate-drawer-in"
        : "animate-window-flip-in";

  const headerCloses = isCard || isDrawer;
  const closeLabel = isCard ? "向下关闭" : isDrawer ? "向右关闭" : "关闭";

  return (
    <div
      className={`fixed inset-0 z-40 flex bg-[var(--overlay)] ${overlayPosition} ${
        closing ? "animate-fade-out pointer-events-none" : "animate-fade"
      }`}
      onMouseDown={(event) => {
        if (!closing && event.target === event.currentTarget) void close();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={
          mode === "new"
            ? type === "todo"
              ? "新建待办"
              : type === "snippet"
                ? "新建小记"
                : "新建便签"
            : type === "todo"
              ? "编辑待办"
              : type === "snippet"
                ? "编辑小记"
                : "编辑便签"
        }
        tabIndex={-1}
        onKeyDown={handleDialogKeyDown}
        className={`flex flex-col overflow-hidden border border-[var(--note-edge)] bg-[var(--note-window)] shadow-[0_30px_80px_-30px_rgba(27,26,22,0.6)] ${dialogShape} ${dialogAnimation}`}
      >
        <div
          onClick={headerCloses ? () => void close() : undefined}
          className={`flex h-12 shrink-0 items-center justify-between px-3 transition-colors border-b border-(--note-edge)/30 ${
            headerCloses ? "cursor-pointer hover:bg-ink/5" : ""
          }`}
        >
          {showMenu ? (
            <div
              className="relative"
              ref={menuRef}
              onClick={(event) => event.stopPropagation()}
              onMouseEnter={openMenu}
              onMouseLeave={closeMenuSoon}
            >
              <button
                type="button"
                aria-label="便签功能菜单"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={(event) => {
                  if (event.detail === 0) {
                    setMenuOpen((open) => !open);
                  } else {
                    openMenu();
                  }
                }}
                className="relative grid size-8 pt-2 cursor-pointer place-items-center rounded-lg text-muted transition hover:text-ink"
              >
                <MenuIcon className="size-5" />
                {status === "saving" && (
                  <span className="absolute right-1 top-1 size-1.5 animate-pulse rounded-full bg-leaf" />
                )}
                {status === "error" && (
                  <span className="absolute right-1 top-1 size-1.5 rounded-full bg-accent" />
                )}
              </button>
              <MenuPanel
                open={menuOpen}
                className="absolute left-0 top-9 z-20 w-48 rounded-xl border border-line p-1 shadow-[0_18px_40px_-20px_rgba(27,26,22,0.5)]"
              >
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={locked}
                  onClick={() => void handleLock()}
                  className="flex cursor-pointer w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] text-ink transition"
                >
                  <span>锁定</span>
                  <span
                    className={`relative h-4 w-7 rounded-full transition ${
                      locked ? "bg-ink" : "bg-line"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 size-3 rounded-full bg-card shadow-sm transition ${
                        locked ? "left-3.5" : "left-0.5"
                      }`}
                    />
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleDelete()}
                  className="flex cursor-pointer w-full items-center rounded-lg px-2.5 py-2 text-left text-[13px] text-accent transition hover:bg-(--note-bg)"
                >
                  删除
                </button>
                <div className="my-1 h-px bg-line/80" />
                <div className="space-y-0.5 px-2.5 pb-1.5 pt-1 text-[10.5px] leading-5 text-muted/80">
                  <div>
                    {status === "saving" ? (
                      "保存中…"
                    ) : status === "error" ? (
                      <button
                        type="button"
                        onClick={() =>
                          void persist(titleRef.current, contentRef.current)
                        }
                        title={error ?? undefined}
                        className="cursor-pointer text-left text-accent underline-offset-2 hover:underline"
                      >
                        保存失败，点击重试
                      </button>
                    ) : savedAt !== null ? (
                      `已保存 ${formatClock(savedAt)}`
                    ) : (
                      "尚未保存"
                    )}
                  </div>
                  {savedNote && (
                    <>
                      <div>创建于 {formatRelativeTime(savedNote.createdAt)}</div>
                      <div>修改于 {formatRelativeTime(savedNote.updatedAt)}</div>
                    </>
                  )}
                </div>
              </MenuPanel>
            </div>
          ) : (
            <span className="size-8" />
          )}

          <div className="flex items-center gap-2">
            {locked && (
              <span className="flex items-center gap-1 text-[11px] text-muted">
                <LockIcon className="size-3" />
                已锁定
              </span>
            )}
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                void close();
              }}
              aria-label={closeLabel}
              title={closeLabel}
              className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:text-ink"
            >
              {isCard ? (
                <ArrowLeftIcon className="size-4 -rotate-90" />
              ) : isDrawer ? (
                <ArrowLeftIcon className="size-4 rotate-180" />
              ) : (
                <CloseIcon className="size-4" />
              )}
            </button>
          </div>
        </div>

        <div className="app-scroll min-h-0 flex-1 overflow-y-auto px-7 pb-5">
          <div className="relative">
            <input
              autoFocus
              value={title}
              onChange={handleTitleChange}
              disabled={locked}
              placeholder="未命名"
              aria-label="便签标题"
              className="w-full bg-transparent pt-5 pb-1 pr-12 text-[22px] font-semibold leading-9 tracking-tight outline-none placeholder:text-muted/35 disabled:cursor-default"
            />
            {count >= 25 && (
              <span className="absolute right-0 top-1/2 -translate-y-1/2 text-[11px] tabular-nums text-muted/60">
                {count}/30
              </span>
            )}
          </div>

          {type !== "todo" ? (
            <div className="mt-5">
              <div ref={editorHostRef} className="block-editor-host" />
            </div>
          ) : (
            <div className="mt-5">
              <TodoEditor
                key={note?.id ?? "new-todo"}
                initialItems={initialTodoItemsRef.current}
                locked={locked}
                onChange={handleTodoChange}
                onToast={onToast}
              />
            </div>
          )}
        </div>
      </div>

      {(type === "block" || type === "snippet") && inlineSelection?.rect && (
        <InlineToolbar
          rect={inlineSelection.rect}
          activeMarks={inlineSelection.activeMarks}
          onToggle={(mark) => editorRef.current?.toggleMark(mark)}
          onDismiss={() => setInlineSelection(null)}
        />
      )}
    </div>
  );
}
