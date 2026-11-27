import type { NoteType } from "../types";

export const NOTE_TYPE_LABELS: Record<NoteType, string> = {
  block: "笔记",
  todo: "待办",
  snippet: "小记",
};

export const NOTE_FILTER_OPTIONS: Array<{
  type: NoteType | null;
  label: string;
}> = [
  { type: null, label: "全部" },
  { type: "block", label: "笔记" },
  { type: "todo", label: "待办" },
  { type: "snippet", label: "小记" },
];

export function noteTypeLabel(type: NoteType): string {
  return NOTE_TYPE_LABELS[type];
}
