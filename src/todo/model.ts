import type { NoteContent, TodoItem } from "../types";
import { cutGraphemes } from "../lib/format";

export const TODO_MAX_ITEMS = 99;
export const TODO_MAX_TEXT = 200;

export interface TodoProgress {
  total: number;
  done: number;
  allDone: boolean;
}

export function newTodoItem(text = ""): TodoItem {
  return {
    id: newTodoId(),
    text,
    done: false,
    doneAt: null,
  };
}

export function newTodoId(): string {
  const cryptoApi = globalThis.crypto as Crypto & {
    randomUUID?: () => string;
  };
  if (typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  return `todo-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

function normalizeDoneAt(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** 过滤空白项、去重 id、修正完成时间，并限制数量和文本长度。 */
export function normalizeTodoItems(items: TodoItem[] | undefined): TodoItem[] {
  const result: TodoItem[] = [];
  const seen = new Set<string>();
  for (const item of items ?? []) {
    const text = cutGraphemes((item.text ?? "").trim(), TODO_MAX_TEXT);
    if (!text) continue;
    const rawId = typeof item.id === "string" ? item.id.trim() : "";
    const id = rawId && !seen.has(rawId) ? rawId : newTodoId();
    seen.add(id);
    const done = Boolean(item.done);
    result.push({
      id,
      text,
      done,
      doneAt: done ? (normalizeDoneAt(item.doneAt) ?? Date.now()) : null,
    });
    if (result.length >= TODO_MAX_ITEMS) break;
  }
  return result;
}

export function todoItemsFromContent(
  content: NoteContent | null | undefined,
): TodoItem[] {
  return normalizeTodoItems(content?.items ?? []);
}

export function todoContentFromItems(items: TodoItem[]): NoteContent {
  return {
    version: 1,
    format: "checklist",
    items: normalizeTodoItems(items),
  };
}

export function todoProgress(items: TodoItem[]): TodoProgress {
  const valid = items.filter((item) => item.text.trim() !== "");
  const done = valid.filter((item) => item.done).length;
  return {
    total: valid.length,
    done,
    allDone: valid.length > 0 && done === valid.length,
  };
}

export function deriveCompletedAt(
  items: TodoItem[],
  previousCompletedAt: number | null,
): number | null {
  const valid = items.filter((item) => item.text.trim() !== "");
  if (valid.length === 0 || !valid.every((item) => item.done)) return null;
  return previousCompletedAt ?? Date.now();
}
