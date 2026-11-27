import type { BlockDocument, InlineMark } from "../types";

export type { InlineMark };

/**
 * 行内格式适配器。
 * 第一步不注入实现，后续工具栏通过 setInlineStyleAdapter 接入。
 */
export interface InlineStyleAdapter {
  getActiveMarks(): InlineMark[];
  toggleMark(mark: InlineMark): void;
}

export interface BlockEditorOptions {
  initialDocument?: BlockDocument;
  readOnly?: boolean;
  singleBlock?: boolean;
  onChange?: (document: BlockDocument) => void;
}

export interface InlineSelectionRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface InlineSelectionState {
  rect: InlineSelectionRect | null;
  activeMarks: InlineMark[];
}

export interface EditorCaretPoint {
  blockId: string;
  offset: number;
}

export interface EditorSelectionSnapshot {
  anchor: EditorCaretPoint;
  focus: EditorCaretPoint;
}

export type InlineSelectionListener = (state: InlineSelectionState) => void;

export abstract class BlockEditor {
  protected readonly options: BlockEditorOptions;
  protected inlineStyleAdapter: InlineStyleAdapter | null = null;

  constructor(options: BlockEditorOptions = {}) {
    this.options = options;
  }

  abstract mount(host: HTMLElement): void;
  abstract focus(): void;
  abstract destroy(): void;
  abstract setReadOnly(readOnly: boolean): void;
  abstract getDocument(): BlockDocument;
  abstract setDocument(document: BlockDocument): void;
  abstract setSelectionListener(
    listener: InlineSelectionListener | null,
  ): void;
  abstract getActiveMarks(): InlineMark[];
  abstract toggleMark(mark: InlineMark): void;

  /** 行内样式的接入位置；第一步保持为空。 */
  setInlineStyleAdapter(adapter: InlineStyleAdapter | null): void {
    this.inlineStyleAdapter = adapter;
  }

  getInlineStyleAdapter(): InlineStyleAdapter | null {
    return this.inlineStyleAdapter;
  }
}
