export type NoteType = "block" | "todo";
export type View = "home" | "trash" | "settings";
export type InlineMark = "bold" | "italic" | "underline" | "strike";

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  doneAt: number | null;
}

export interface TextSpan {
  text: string;
  marks: InlineMark[];
}

export interface TextBlock {
  id: string;
  type: "text";
  spans: TextSpan[];
}

export interface BlockDocument {
  version: 1;
  blocks: TextBlock[];
}

export interface NoteContent {
  version: number;
  format: string;
  text?: string;
  items?: TodoItem[];
  doc?: BlockDocument;
}

export interface NoteSummary {
  id: string;
  type: NoteType;
  title: string;
  summary: string;
  order: number;
  createdAt: number;
  updatedAt: number;
  trashedAt: number | null;
  completedAt: number | null;
  isLocked: boolean;
}

export interface Note extends NoteSummary {
  content: NoteContent;
}

export interface NotePage {
  items: NoteSummary[];
  nextCursor: string | null;
  hasMore: boolean;
}

export function emptyContent(type: NoteType): NoteContent {
  return type === "block"
    ? { version: 1, format: "plain", text: "" }
    : { version: 1, format: "checklist", items: [] };
}
