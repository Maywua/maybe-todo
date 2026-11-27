import { useEffect } from "react";
import type { ReactNode } from "react";
import { useMenu } from "../hooks/useMenu";
import { inTauri } from "../lib/runtime";
import { NOTE_FILTER_OPTIONS, NOTE_TYPE_LABELS } from "../lib/noteTypes";
import type { NoteType } from "../types";
import MenuPanel from "./MenuPanel";
import {
  CheckIcon,
  FilterIcon,
  MenuIcon,
  NoteIcon,
  PlusIcon,
  SnippetIcon,
  TodoIcon,
} from "./icons";
import WindowControls from "./WindowControls";

interface Props {
  filterType: NoteType | null;
  onFilterChange: (type: NoteType | null) => void;
  onNew: (type: NoteType) => void;
  onOpenPanel: () => void;
  blocked: boolean;
}

export default function HomeHeader({
  filterType,
  onFilterChange,
  onNew,
  onOpenPanel,
  blocked,
}: Props) {
  const add = useMenu();
  const filter = useMenu();

  useEffect(() => {
    if (blocked) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "n") {
        event.preventDefault();
        add.setOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [add.setOpen, blocked]);

  const handleAddClick = () => {
    add.setOpen(false);
    onNew("block");
  };

  const addControl = (
    <div className="relative" ref={add.ref} {...add.hoverProps}>
      <button
        type="button"
        aria-label="新建笔记"
        title="新建笔记"
        onClick={handleAddClick}
        className="grid size-9 cursor-pointer place-items-center rounded-xl text-ink/65 transition hover:text-ink"
      >
        <PlusIcon className="size-5" />
      </button>
      <MenuPanel
        open={add.open}
        align={inTauri ? "left" : "right"}
        className={`absolute top-11 z-40 w-40 rounded-xl border border-line p-1 shadow-[0_18px_40px_-20px_rgba(27,26,22,0.5)] ${
          inTauri ? "left-0" : "right-0"
        }`}
      >
        <MenuItem
          icon={<NoteIcon className="size-4" />}
          onClick={() => {
            add.setOpen(false);
            onNew("block");
          }}
        >
          新建笔记
        </MenuItem>
        <MenuItem
          icon={<TodoIcon className="size-4" />}
          onClick={() => {
            add.setOpen(false);
            onNew("todo");
          }}
        >
          新建待办
        </MenuItem>
        <MenuItem
          icon={<SnippetIcon className="size-4" />}
          onClick={() => {
            add.setOpen(false);
            onNew("snippet");
          }}
        >
          新建小记
        </MenuItem>
      </MenuPanel>
    </div>
  );

  const filterControl = (
    <div className="relative" ref={filter.ref}>
      <button
        type="button"
        disabled={blocked}
        aria-label={
          filterType ? `筛选：${NOTE_TYPE_LABELS[filterType]}` : "筛选便签"
        }
        title="筛选便签"
        aria-haspopup="menu"
        aria-expanded={filter.open}
        onClick={() => filter.setOpen((open) => !open)}
        className={`flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-[12px] transition hover:text-ink disabled:cursor-default disabled:opacity-40 ${
          filterType ? "text-ink" : "text-ink/65"
        }`}
      >
        <FilterIcon className="size-4" />
        {filterType && <span>{NOTE_TYPE_LABELS[filterType]}</span>}
      </button>
      <MenuPanel
        open={filter.open}
        align="left"
        className="absolute left-0 top-11 z-40 w-36 rounded-xl border border-line p-1 shadow-[0_18px_40px_-20px_rgba(27,26,22,0.5)]"
      >
        {NOTE_FILTER_OPTIONS.map((option) => {
          const active = filterType === option.type;
          return (
            <button
              key={option.type ?? "all"}
              type="button"
              role="menuitemradio"
              aria-checked={active}
              onClick={() => {
                onFilterChange(option.type);
                filter.setOpen(false);
              }}
              className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] transition hover:bg-(--note-bg) ${
                active ? "text-ink" : "text-ink/70"
              }`}
            >
              <span>{option.label}</span>
              {active && <CheckIcon className="size-3.5 text-accent" />}
            </button>
          );
        })}
      </MenuPanel>
    </div>
  );

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-transparent">
      <div
        className={
          inTauri
            ? "flex h-14 w-full items-center gap-1 px-4"
            : "mx-auto flex h-14 max-w-5xl items-center gap-1 px-4"
        }
      >
        <button
          type="button"
          aria-label="功能菜单"
          aria-haspopup="dialog"
          onClick={onOpenPanel}
          className="grid size-9 cursor-pointer place-items-center rounded-xl hover:text-ink"
        >
          <MenuIcon className="size-5" />
        </button>

        {filterControl}

        {inTauri && addControl}

        <div
          data-tauri-drag-region
          className="h-full min-w-0 flex-1"
          aria-hidden="true"
        />

        {!inTauri && addControl}

        <WindowControls />
      </div>
    </header>
  );
}

function MenuItem({
  children,
  icon,
  onClick,
}: {
  children: ReactNode;
  icon?: ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink transition hover:bg-(--note-bg)"
    >
      {icon && (
        <span className="grid size-4 shrink-0 place-items-center text-muted">
          {icon}
        </span>
      )}
      {children}
    </button>
  );
}
