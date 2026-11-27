import {
  BlockEditor,
  type EditorCaretPoint,
  type EditorSelectionSnapshot,
  type InlineMark,
  type InlineSelectionListener,
} from "./BlockEditor";
import {
  createEmptyDocument,
  newBlockId,
  normalizeDocument,
  normalizeSpans,
} from "./document";
import type { BlockDocument, TextBlock, TextSpan } from "../types";

const MARK_COMMANDS: Record<InlineMark, string> = {
  bold: "bold",
  italic: "italic",
  underline: "underline",
  strike: "strikeThrough",
};

const MARK_TAGS: Record<InlineMark, string> = {
  bold: "strong",
  italic: "em",
  underline: "u",
  strike: "s",
};

const TAG_MARKS: Record<string, InlineMark> = {
  strong: "bold",
  b: "bold",
  em: "italic",
  i: "italic",
  u: "underline",
  s: "strike",
  strike: "strike",
  del: "strike",
};

interface FocusContext {
  block: HTMLDivElement;
  range: Range;
  selection: Selection;
}

interface LineBand {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface PendingBlockDrag {
  pointerId: number;
  source: HTMLDivElement;
  handle: HTMLElement;
  startX: number;
  startY: number;
  active: boolean;
}

interface HistoryEntry {
  document: BlockDocument;
  selection: EditorSelectionSnapshot | null;
}

export class PlainBlockEditor extends BlockEditor {
  private host: HTMLElement | null = null;
  private root: HTMLDivElement | null = null;
  private selectionListener: InlineSelectionListener | null = null;
  private pointerSelecting = false;
  private selectionReleaseTimer: number | null = null;
  private dragSource: HTMLDivElement | null = null;
  private dropLine: HTMLDivElement | null = null;
  private dropIndex: number | null = null;
  private dragFrame: number | null = null;
  private dragPointerY = 0;
  private pendingDrag: PendingBlockDrag | null = null;
  private history: HistoryEntry[] = [];
  private historyIndex = -1;
  private lastHistoryAt = 0;
  private lastHistoryWasTyping = false;
  private restoringHistory = false;

  mount(host: HTMLElement): void {
    this.destroy();
    this.host = host;

    const root = document.createElement("div");
    root.className = "block-editor";
    root.contentEditable = this.options.readOnly ? "false" : "true";
    root.setAttribute("role", "textbox");
    root.setAttribute("aria-multiline", "true");
    root.setAttribute("aria-label", "文本块编辑器");

    const initial = this.options.initialDocument
      ? normalizeDocument(this.options.initialDocument)
      : createEmptyDocument();
    for (const block of initial.blocks) {
      root.append(this.createBlockElement(block));
    }

    const dropLine = document.createElement("div");
    dropLine.className = "block-editor-drop-line";
    dropLine.contentEditable = "false";
    dropLine.setAttribute("aria-hidden", "true");
    root.append(dropLine);

    root.addEventListener("beforeinput", this.handleBeforeInput);
    root.addEventListener("input", this.handleInput);
    root.addEventListener("keydown", this.handleKeyDown);
    root.addEventListener("paste", this.handlePaste);
    root.addEventListener("dragstart", this.preventNativeDrag);
    root.addEventListener("pointerdown", this.handleHandlePointerDown);
    root.addEventListener("focus", this.handleRootFocus);
    root.addEventListener("blur", this.handleRootBlur);
    host.addEventListener("click", this.handleHostClick);
    document.addEventListener("selectionchange", this.handleSelectionChange);
    document.addEventListener("pointerdown", this.handlePointerDown);
    document.addEventListener("pointermove", this.handleCustomPointerMove);
    document.addEventListener("pointerup", this.handleCustomPointerUp);
    document.addEventListener("pointercancel", this.handleCustomPointerCancel);
    document.addEventListener("pointerup", this.handlePointerUp);

    this.root = root;
    this.dropLine = dropLine;
    host.replaceChildren(root);
    this.resetHistory();
  }

  focus(): void {
    this.root?.focus();
  }

  setReadOnly(readOnly: boolean): void {
    if (this.root) {
      this.root.contentEditable = readOnly ? "false" : "true";
    }
    if (readOnly) this.emitSelection(true);
  }

  setSelectionListener(listener: InlineSelectionListener | null): void {
    this.selectionListener = listener;
  }

  getActiveMarks(): InlineMark[] {
    if (!this.hasSelection()) return [];
    return (Object.keys(MARK_COMMANDS) as InlineMark[]).filter((mark) => {
      try {
        return document.queryCommandState(MARK_COMMANDS[mark]);
      } catch {
        return false;
      }
    });
  }

  toggleMark(mark: InlineMark): void {
    if (!this.hasSelection()) return;
    document.execCommand(MARK_COMMANDS[mark], false);
    this.emitChange();
    this.emitSelection();
  }

  getDocument(): BlockDocument {
    return this.serializeDocument();
  }

  setDocument(document: BlockDocument): void {
    if (!this.root) return;
    const normalized = normalizeDocument(document);
    const blocks = normalized.blocks.map((block) =>
      this.createBlockElement(block),
    );
    this.root.replaceChildren(...blocks);
    if (this.dropLine) this.root.append(this.dropLine);
    this.syncBlockStates();
    this.emitSelection(true);
  }

  destroy(): void {
    if (this.root) {
      this.root.removeEventListener("beforeinput", this.handleBeforeInput);
      this.root.removeEventListener("input", this.handleInput);
      this.root.removeEventListener("keydown", this.handleKeyDown);
      this.root.removeEventListener("paste", this.handlePaste);
      this.root.removeEventListener("dragstart", this.preventNativeDrag);
      this.root.removeEventListener("pointerdown", this.handleHandlePointerDown);
      this.root.removeEventListener("focus", this.handleRootFocus);
      this.root.removeEventListener("blur", this.handleRootBlur);
      this.host?.removeEventListener("click", this.handleHostClick);
      this.root.remove();
    }
    document.removeEventListener("selectionchange", this.handleSelectionChange);
    document.removeEventListener("pointerdown", this.handlePointerDown);
    document.removeEventListener("pointermove", this.handleCustomPointerMove);
    document.removeEventListener("pointerup", this.handleCustomPointerUp);
    document.removeEventListener("pointercancel", this.handleCustomPointerCancel);
    document.removeEventListener("pointerup", this.handlePointerUp);
    if (this.selectionReleaseTimer !== null) {
      window.clearTimeout(this.selectionReleaseTimer);
      this.selectionReleaseTimer = null;
    }
    this.pointerSelecting = false;
    this.emitSelection(true);
    this.clearDragState();
    this.host?.replaceChildren();
    this.host = null;
    this.root = null;
    this.dropLine = null;
    this.selectionListener = null;
  }

  private createBlockElement(source?: TextBlock): HTMLDivElement {
    const block = document.createElement("div");
    block.className = "block-editor-block";
    block.dataset.blockId = source?.id ?? newBlockId();
    const spans = normalizeSpans(source?.spans);
    for (const span of spans) {
      this.appendSpan(block, span);
    }
    if (!block.childNodes.length) {
      block.append(document.createElement("br"));
    }
    this.attachDragHandle(block);
    block.classList.toggle("is-empty", this.isBlockEmpty(block));
    return block;
  }

  private appendSpan(parent: Node, span: TextSpan): void {
    if (!span.text) return;
    const parts = span.text.split("\n");
    parts.forEach((part, index) => {
      if (part) {
        let node: Node = document.createTextNode(part);
        for (const mark of [...span.marks].reverse()) {
          const wrapper = document.createElement(MARK_TAGS[mark]);
          wrapper.append(node);
          node = wrapper;
        }
        parent.appendChild(node);
      }
      if (index < parts.length - 1) {
        parent.appendChild(document.createElement("br"));
      }
    });
  }

  private readSpans(block: HTMLDivElement): TextSpan[] {
    const contentNodes = Array.from(block.childNodes).filter(
      (node) =>
        !(
          node instanceof Element &&
          node.classList.contains("block-editor-drag-handle")
        ),
    );
    if (
      contentNodes.length === 1 &&
      contentNodes[0] instanceof HTMLBRElement
    ) {
      return [];
    }

    const spans: TextSpan[] = [];
    const add = (text: string, marks: InlineMark[]) => {
      if (!text) return;
      spans.push({
        text: text.replace(/\u00a0/g, " "),
        marks: [...marks],
      });
    };
    const walk = (node: Node, marks: InlineMark[]) => {
      if (node.nodeType === Node.TEXT_NODE) {
        add(node.textContent ?? "", marks);
        return;
      }
      if (!(node instanceof Element)) return;
      if (node.classList.contains("block-editor-drag-handle")) return;
      const tag = node.tagName.toLowerCase();
      if (tag === "br") {
        add("\n", marks);
        return;
      }
      const mark = TAG_MARKS[tag];
      const nextMarks = mark ? [...marks, mark] : marks;
      for (const child of Array.from(node.childNodes)) {
        walk(child, nextMarks);
      }
    };
    for (const node of contentNodes) walk(node, []);
    return normalizeSpans(spans);
  }

  private serializeDocument(): BlockDocument {
    if (!this.root) return createEmptyDocument();
    const seen = new Set<string>();
    const blocks: TextBlock[] = [];
    for (const child of Array.from(this.root.children)) {
      if (
        !(child instanceof HTMLDivElement) ||
        !child.classList.contains("block-editor-block")
      ) {
        continue;
      }
      let id = child.dataset.blockId;
      if (!id || seen.has(id)) id = newBlockId();
      seen.add(id);
      blocks.push({
        id,
        type: "text",
        spans: this.readSpans(child),
      });
    }
    return normalizeDocument({ version: 1, blocks });
  }

  private emitChange(coalesce = false): void {
    const document = this.getDocument();
    this.recordHistory(document, this.captureSelection(), coalesce);
    this.syncBlockStates();
    this.options.onChange?.(document);
  }

  private handleInput = (): void => {
    this.emitChange(true);
  };

  private handleRootFocus = (): void => {
    this.syncBlockStates();
  };

  private handleRootBlur = (): void => {
    this.getBlocks().forEach((block) => {
      block.classList.remove("is-focused");
    });
  };

  private handleHostClick = (event: MouseEvent): void => {
    if (!this.root || this.options.readOnly) return;
    if (
      event.target instanceof Element &&
      event.target.closest(".block-editor-block")
    ) {
      return;
    }
    event.preventDefault();
    this.focusTailBlock();
  };

  private focusTailBlock(): void {
    if (!this.root) return;
    const blocks = this.getBlocks();
    if (blocks.length === 0) return;
    let target = blocks[blocks.length - 1];
    let created = false;

    if (!this.isBlockEmpty(target)) {
      if (this.options.singleBlock) {
        this.root.focus();
        this.applyCaretRange(
          this.rangeAtBlockEnd(target),
          target,
          false,
        );
        this.syncBlockStates();
        return;
      }
      const next = this.createBlockElement();
      this.ensureBlockNotEmpty(next);
      if (this.dropLine?.parentNode === this.root) {
        this.root.insertBefore(next, this.dropLine);
      } else {
        this.root.append(next);
      }
      target = next;
      created = true;
    }

    this.root.focus();
    this.applyCaretRange(
      this.rangeAtBlockStart(target),
      target,
      false,
    );
    this.syncBlockStates();
    if (created) this.emitChange();
  };

  private syncBlockStates(): void {
    if (!this.root) return;
    const selected = this.blockFromSelection();
    for (const block of this.getBlocks()) {
      block.classList.toggle("is-empty", this.isBlockEmpty(block));
      block.classList.toggle("is-focused", block === selected);
    }
  };

  private handleBeforeInput = (event: InputEvent): void => {
    if (event.isComposing) return;
    if (event.inputType === "historyUndo") {
      event.preventDefault();
      this.undo();
      return;
    }
    if (event.inputType === "historyRedo") {
      event.preventDefault();
      this.redo();
      return;
    }
    if (event.inputType === "insertParagraph" && this.options.singleBlock) {
      event.preventDefault();
      this.insertLineBreak();
      return;
    }
    if (event.inputType === "insertParagraph") {
      event.preventDefault();
      this.splitBlock();
    } else if (event.inputType === "insertLineBreak") {
      event.preventDefault();
      this.insertLineBreak();
    } else if (event.inputType === "deleteContentBackward") {
      if (this.mergeIntoPreviousBlock()) event.preventDefault();
    } else if (event.inputType === "deleteContentForward") {
      if (this.mergeNextBlock()) event.preventDefault();
    }
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.isComposing) return;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.insertLineBreak();
      return;
    }
    if (event.key === "Enter" && this.options.singleBlock) {
      event.preventDefault();
      this.insertLineBreak();
      return;
    }
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === "z") {
      event.preventDefault();
      if (event.shiftKey) {
        this.redo();
      } else {
        this.undo();
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key === "y") {
      event.preventDefault();
      this.redo();
      return;
    }
    if (event.key.startsWith("Arrow")) {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.defaultPrevented
      ) {
        return;
      }
      if (this.handleArrowKey(event)) {
        event.preventDefault();
      }
      return;
    }
    if (!(event.metaKey || event.ctrlKey)) return;
    const mark =
      key === "b"
        ? "bold"
        : key === "i"
          ? "italic"
          : key === "u"
            ? "underline"
            : null;
    if (!mark) return;
    event.preventDefault();
    this.toggleMark(mark);
  };

  private handleArrowKey(event: KeyboardEvent): boolean {
    const context = this.focusContext();
    if (!context) return false;
    const { block, range, selection } = context;
    if (!event.shiftKey && !selection.isCollapsed) return false;

    const blocks = this.getBlocks();
    const index = blocks.indexOf(block);
    if (index < 0) return false;

    if (event.key === "ArrowLeft") {
      if (!this.isCaretAtStart(block, range)) return false;
      if (index === 0) return false;
      const target = this.rangeAtBlockEnd(blocks[index - 1]);
      this.applyCaretRange(target, blocks[index - 1], event.shiftKey);
      return true;
    }

    if (event.key === "ArrowRight") {
      if (!this.isCaretAtEnd(block, range)) return false;
      if (index >= blocks.length - 1) return false;
      const target = this.rangeAtBlockStart(blocks[index + 1]);
      this.applyCaretRange(target, blocks[index + 1], event.shiftKey);
      return true;
    }

    if (event.key === "ArrowUp") {
      const bands = this.lineBands(block);
      const lineIndex = this.caretLineIndex(bands, range);
      if (lineIndex === null) return false;
      const x = this.caretX(range, block);
      if (lineIndex > 0) {
        const target = this.rangeAtLine(block, bands[lineIndex - 1], x);
        this.applyCaretRange(target, block, event.shiftKey);
        return true;
      }
      if (index === 0) {
        const target = this.rangeAtBlockStart(block);
        this.applyCaretRange(target, block, event.shiftKey);
        return true;
      }
      const previous = blocks[index - 1];
      const previousBands = this.lineBands(previous);
      const target = this.rangeAtLine(
        previous,
        previousBands[previousBands.length - 1],
        x,
      );
      this.applyCaretRange(target, previous, event.shiftKey);
      return true;
    }

    if (event.key === "ArrowDown") {
      const bands = this.lineBands(block);
      const lineIndex = this.caretLineIndex(bands, range);
      if (lineIndex === null) return false;
      const x = this.caretX(range, block);
      if (lineIndex < bands.length - 1) {
        const target = this.rangeAtLine(block, bands[lineIndex + 1], x);
        this.applyCaretRange(target, block, event.shiftKey);
        return true;
      }
      if (index >= blocks.length - 1) {
        const target = this.rangeAtBlockEnd(block);
        this.applyCaretRange(target, block, event.shiftKey);
        return true;
      }
      const next = blocks[index + 1];
      const nextBands = this.lineBands(next);
      const target = this.rangeAtLine(next, nextBands[0], x);
      this.applyCaretRange(target, next, event.shiftKey);
      return true;
    }

    return false;
  }

  private focusContext(): FocusContext | null {
    const selection = window.getSelection();
    if (!this.root || !selection || selection.rangeCount === 0) return null;
    const focusNode = selection.focusNode;
    if (!focusNode) return null;
    const focusElement =
      focusNode.nodeType === Node.ELEMENT_NODE
        ? (focusNode as Element)
        : focusNode.parentElement;
    const block = focusElement?.closest<HTMLDivElement>(".block-editor-block");
    if (!block || !this.root.contains(block)) return null;
    const range = document.createRange();
    range.setStart(focusNode, selection.focusOffset);
    range.collapse(true);
    return { block, range, selection };
  }

  private caretX(range: Range, block: HTMLDivElement): number {
    const rect = this.caretRect(range);
    return rect?.left ?? block.getBoundingClientRect().left + 4;
  }

  private caretRect(range: Range): DOMRect | null {
    const rects = Array.from(range.getClientRects()).filter(
      (rect) => rect.width > 0 || rect.height > 0,
    );
    if (rects.length > 0) return rects[0];
    const rect = range.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0 ? rect : null;
  }

  private lineBands(block: HTMLDivElement): LineBand[] {
    const content = this.contentNodes(block);
    const range = document.createRange();
    if (content.length > 0) {
      range.setStartBefore(content[0]);
      range.setEndAfter(content[content.length - 1]);
    } else {
      range.selectNodeContents(block);
    }
    const rects = Array.from(range.getClientRects())
      .filter((rect) => rect.height > 0)
      .sort((left, right) => left.top - right.top || left.left - right.left);
    const bands: LineBand[] = [];
    for (const rect of rects) {
      const previous = bands[bands.length - 1];
      if (previous && Math.abs(rect.top - previous.top) <= 3) {
        previous.top = Math.min(previous.top, rect.top);
        previous.bottom = Math.max(previous.bottom, rect.bottom);
        previous.left = Math.min(previous.left, rect.left);
        previous.right = Math.max(previous.right, rect.right);
      } else {
        bands.push({
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
        });
      }
    }
    if (bands.length === 0) {
      const rect = block.getBoundingClientRect();
      return [
        {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
        },
      ];
    }
    return bands;
  }

  private caretLineIndex(
    bands: LineBand[],
    range: Range,
  ): number | null {
    const caret = this.caretRect(range);
    if (!caret) return null;
    const y = caret.top + Math.min(2, caret.height / 2);
    const exact = bands.findIndex(
      (band) => y >= band.top - 2 && y <= band.bottom + 2,
    );
    if (exact >= 0) return exact;
    let nearest = 0;
    let distance = Number.POSITIVE_INFINITY;
    bands.forEach((band, index) => {
      const center = (band.top + band.bottom) / 2;
      const nextDistance = Math.abs(center - y);
      if (nextDistance < distance) {
        distance = nextDistance;
        nearest = index;
      }
    });
    return nearest;
  }

  private rangeAtBlockStart(block: HTMLDivElement): Range {
    const range = document.createRange();
    const first = this.contentNodes(block)[0];
    if (first) {
      range.setStartBefore(first);
    } else {
      range.selectNodeContents(block);
    }
    range.collapse(true);
    return range;
  }

  private rangeAtBlockEnd(block: HTMLDivElement): Range {
    const range = document.createRange();
    range.selectNodeContents(block);
    range.collapse(false);
    return range;
  }

  private rangeAtLine(
    block: HTMLDivElement,
    band: LineBand,
    x: number,
  ): Range {
    const left = Math.min(
      Math.max(x, band.left + 1),
      Math.max(band.left + 1, band.right - 1),
    );
    const y = band.top + Math.max(1, (band.bottom - band.top) / 2);
    const doc = document as Document & {
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
      caretPositionFromPoint?: (
        x: number,
        y: number,
      ) => { offsetNode: Node; offset: number } | null;
    };
    let point: Range | null = doc.caretRangeFromPoint?.(left, y) ?? null;
    if (!point && doc.caretPositionFromPoint) {
      const position = doc.caretPositionFromPoint(left, y);
      if (position) {
        point = document.createRange();
        point.setStart(position.offsetNode, position.offset);
        point.collapse(true);
      }
    }
    if (point && block.contains(point.startContainer)) {
      return point;
    }
    return this.rangeAtBlockStart(block);
  }

  private applyCaretRange(
    target: Range,
    block: HTMLDivElement,
    extend: boolean,
  ): void {
    const selection = window.getSelection();
    if (!selection) return;
    if (extend && selection.anchorNode) {
      try {
        selection.setBaseAndExtent(
          selection.anchorNode,
          selection.anchorOffset,
          target.startContainer,
          target.startOffset,
        );
      } catch {
        selection.removeAllRanges();
        selection.addRange(target);
      }
    } else {
      selection.removeAllRanges();
      selection.addRange(target);
    }
    block.scrollIntoView({ block: "nearest" });
  }

  private handlePaste = (event: ClipboardEvent): void => {
    event.preventDefault();
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (!text) return;
    this.insertPlainText(text.replace(/\r\n?/g, "\n"));
  };

  private handleSelectionChange = (): void => {
    if (!this.restoringHistory) {
      const entry = this.history[this.historyIndex];
      if (entry) {
        const snapshot = this.captureSelection();
        if (snapshot) entry.selection = snapshot;
      }
    }
    this.syncBlockStates();
    if (this.pointerSelecting) return;
    this.emitSelection();
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (!this.root || !(event.target instanceof Node)) return;
    if (!this.root.contains(event.target)) return;
    this.pointerSelecting = true;
    this.emitSelection(true);
  };

  private handlePointerUp = (): void => {
    if (!this.pointerSelecting) return;
    this.pointerSelecting = false;
    if (this.selectionReleaseTimer !== null) {
      window.clearTimeout(this.selectionReleaseTimer);
    }
    this.selectionReleaseTimer = window.setTimeout(() => {
      this.selectionReleaseTimer = null;
      this.emitSelection();
    }, 0);
  };

  private preventNativeDrag = (event: DragEvent): void => {
    event.preventDefault();
  };

  private handleHandlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    const handle = event.target.closest(".block-editor-drag-handle");
    const block = handle?.parentElement;
    if (
      !(handle instanceof HTMLElement) ||
      !(block instanceof HTMLDivElement) ||
      !block.classList.contains("block-editor-block")
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    this.clearDragState();
    this.pendingDrag = {
      pointerId: event.pointerId,
      source: block,
      handle,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      // 某些 WebView 环境不支持 pointer capture。
    }
  };

  private handleCustomPointerMove = (event: PointerEvent): void => {
    const pending = this.pendingDrag;
    if (!pending || pending.pointerId !== event.pointerId) return;

    if (!pending.active) {
      const dx = event.clientX - pending.startX;
      const dy = event.clientY - pending.startY;
      if (dx * dx + dy * dy < 9) return;
      pending.active = true;
      this.dragSource = pending.source;
      this.dragPointerY = event.clientY;
      this.dropIndex = null;
      this.clearDropIndicator();
      document.body.classList.add("is-block-dragging");
      this.dragSource.classList.add("is-dragging");
      this.cancelDragFrame();
      this.dragFrame = window.requestAnimationFrame(this.tickDrag);
    } else {
      this.dragPointerY = event.clientY;
    }
    event.preventDefault();
  };

  private handleCustomPointerUp = (event: PointerEvent): void => {
    const pending = this.pendingDrag;
    if (!pending || pending.pointerId !== event.pointerId) return;
    const handle = pending.handle;
    if (pending.active) {
      this.commitDragDrop();
    }
    this.clearDragState();
    try {
      handle.releasePointerCapture(event.pointerId);
    } catch {
      // 忽略已释放的 pointer capture。
    }
  };

  private handleCustomPointerCancel = (event: PointerEvent): void => {
    const pending = this.pendingDrag;
    if (!pending || pending.pointerId !== event.pointerId) return;
    this.clearDragState();
  };

  private tickDrag = (): void => {
    this.dragFrame = null;
    if (!this.dragSource) return;
    this.updateDropTarget(this.dragPointerY);
    this.autoScroll(this.dragPointerY);
    if (this.dragSource) {
      this.dragFrame = window.requestAnimationFrame(this.tickDrag);
    }
  };

  private updateDropTarget(y: number): void {
    const blocks = this.getBlocks();
    if (blocks.length === 0) {
      this.clearDropIndicator();
      return;
    }

    let index = blocks.length;
    for (let position = 0; position < blocks.length; position += 1) {
      const rect = blocks[position].getBoundingClientRect();
      if (y < rect.top + rect.height / 2) {
        index = position;
        break;
      }
    }

    if (this.dropIndex !== null && index !== this.dropIndex) {
      const boundaryBlock = blocks[Math.min(this.dropIndex, blocks.length - 1)];
      const boundaryRect = boundaryBlock.getBoundingClientRect();
      const boundary = boundaryRect.top + boundaryRect.height / 2;
      if (Math.abs(y - boundary) < 6) {
        index = this.dropIndex;
      }
    }

    this.dropIndex = index;
    this.positionDropLine(index, blocks);
  }

  private positionDropLine(
    index: number,
    blocks: HTMLDivElement[],
  ): void {
    if (!this.root || !this.dropLine) return;
    const rootTop = this.root.getBoundingClientRect().top;
    let top: number;
    if (blocks.length === 0) {
      top = 0;
    } else if (index <= 0) {
      top = blocks[0].getBoundingClientRect().top - rootTop - 4;
    } else if (index >= blocks.length) {
      const last = blocks[blocks.length - 1].getBoundingClientRect();
      top = last.bottom - rootTop + 4;
    } else {
      top = blocks[index].getBoundingClientRect().top - rootTop - 4;
    }
    this.dropLine.style.top = `${top}px`;
    this.dropLine.classList.add("is-visible");
  }

  private autoScroll(y: number): void {
    const scroller = this.root?.closest(".app-scroll");
    if (!(scroller instanceof HTMLElement)) return;
    const rect = scroller.getBoundingClientRect();
    const edge = 48;
    let delta = 0;
    if (y < rect.top + edge) {
      delta = Math.max(-14, (y - (rect.top + edge)) * 0.35);
    } else if (y > rect.bottom - edge) {
      delta = Math.min(14, (y - (rect.bottom - edge)) * 0.35);
    }
    if (delta !== 0) {
      scroller.scrollTop += delta;
    }
  }

  private commitDragDrop(): void {
    const source = this.dragSource;
    const targetIndex = this.dropIndex;
    if (!source || targetIndex === null) return;
    const blocks = this.getBlocks();
    const sourceIndex = blocks.indexOf(source);
    if (sourceIndex < 0) return;

    let insertIndex = targetIndex;
    source.remove();
    const remaining = this.getBlocks();
    if (insertIndex > sourceIndex) insertIndex -= 1;
    const reference = remaining[insertIndex] ?? null;
    if (reference) {
      this.root?.insertBefore(source, reference);
    } else if (this.dropLine?.parentNode === this.root) {
      this.root?.insertBefore(source, this.dropLine);
    } else {
      this.root?.append(source);
    }
    source.scrollIntoView({ block: "nearest" });
    this.emitChange();
  }

  private cancelDragFrame(): void {
    if (this.dragFrame !== null) {
      window.cancelAnimationFrame(this.dragFrame);
      this.dragFrame = null;
    }
  }

  private clearDropIndicator(): void {
    this.dropLine?.classList.remove("is-visible");
    this.dropIndex = null;
  }

  private clearDragState(): void {
    this.cancelDragFrame();
    document.body.classList.remove("is-block-dragging");
    if (this.dragSource) {
      this.dragSource.classList.remove("is-dragging");
    }
    this.clearDropIndicator();
    this.dragSource = null;
    this.pendingDrag = null;
  }

  private resetHistory(): void {
    this.history = [{ document: this.getDocument(), selection: null }];
    this.historyIndex = 0;
    this.lastHistoryAt = 0;
    this.lastHistoryWasTyping = false;
  }

  private recordHistory(
    document: BlockDocument,
    selection: EditorSelectionSnapshot | null,
    coalesce: boolean,
  ): void {
    if (this.restoringHistory) return;
    const current = this.history[this.historyIndex];
    if (
      current &&
      this.documentsEqual(current.document, document) &&
      this.selectionsEqual(current.selection, selection)
    ) {
      return;
    }

    const now = Date.now();
    const canCoalesce =
      coalesce &&
      this.lastHistoryWasTyping &&
      now - this.lastHistoryAt < 700 &&
      this.historyIndex > 0 &&
      this.historyIndex === this.history.length - 1;

    if (canCoalesce) {
      this.history[this.historyIndex] = { document, selection };
    } else {
      this.history = this.history.slice(0, this.historyIndex + 1);
      this.history.push({ document, selection });
      this.historyIndex = this.history.length - 1;
      if (this.history.length > 100) {
        this.history.shift();
        this.historyIndex -= 1;
      }
    }
    this.lastHistoryAt = now;
    this.lastHistoryWasTyping = coalesce;
  }

  private documentsEqual(left: BlockDocument, right: BlockDocument): boolean {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  private selectionsEqual(
    left: EditorSelectionSnapshot | null,
    right: EditorSelectionSnapshot | null,
  ): boolean {
    if (!left || !right) return left === right;
    return (
      left.anchor.blockId === right.anchor.blockId &&
      left.anchor.offset === right.anchor.offset &&
      left.focus.blockId === right.focus.blockId &&
      left.focus.offset === right.focus.offset
    );
  }

  private undo(): void {
    if (this.options.readOnly || this.historyIndex <= 0) return;
    this.historyIndex -= 1;
    this.restoreHistoryEntry();
  }

  private redo(): void {
    if (
      this.options.readOnly ||
      this.historyIndex >= this.history.length - 1
    ) {
      return;
    }
    this.historyIndex += 1;
    this.restoreHistoryEntry();
  }

  private restoreHistoryEntry(): void {
    const entry = this.history[this.historyIndex];
    if (!entry || !this.root) return;
    this.restoringHistory = true;
    try {
      this.clearDragState();
      this.setDocument(entry.document);
      this.restoreSelection(entry.selection);
      this.syncBlockStates();
    } finally {
      this.restoringHistory = false;
    }
    this.lastHistoryAt = Date.now();
    this.lastHistoryWasTyping = false;
    this.options.onChange?.(this.getDocument());
    this.emitSelection();
  }

  private captureSelection(): EditorSelectionSnapshot | null {
    const selection = window.getSelection();
    if (!this.root || !selection || selection.rangeCount === 0) return null;
    const { anchorNode, focusNode } = selection;
    if (
      !anchorNode ||
      !focusNode ||
      !this.root.contains(anchorNode) ||
      !this.root.contains(focusNode)
    ) {
      return null;
    }
    const anchor = this.caretPointFromNode(anchorNode, selection.anchorOffset);
    const focus = this.caretPointFromNode(focusNode, selection.focusOffset);
    if (!anchor || !focus) return null;
    return { anchor, focus };
  }

  private caretPointFromNode(
    node: Node,
    offset: number,
  ): EditorCaretPoint | null {
    const element =
      node.nodeType === Node.ELEMENT_NODE
        ? (node as Element)
        : node.parentElement;
    const block = element?.closest<HTMLDivElement>(".block-editor-block");
    if (!block || !this.root || !this.root.contains(block)) return null;
    const blockId = block.dataset.blockId;
    if (!blockId) return null;
    return {
      blockId,
      offset: this.blockOffsetAtPoint(block, node, offset),
    };
  }

  private blockSegments(
    block: HTMLDivElement,
  ): Array<{ node: Node; length: number; isBreak: boolean }> {
    const segments: Array<{
      node: Node;
      length: number;
      isBreak: boolean;
    }> = [];
    const visit = (parent: Node): void => {
      for (const child of Array.from(parent.childNodes)) {
        if (
          child instanceof Element &&
          child.classList.contains("block-editor-drag-handle")
        ) {
          continue;
        }
        if (child.nodeType === Node.TEXT_NODE) {
          const length = (child.textContent ?? "").length;
          if (length > 0) {
            segments.push({ node: child, length, isBreak: false });
          }
        } else if (child instanceof HTMLBRElement) {
          segments.push({ node: child, length: 1, isBreak: true });
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          visit(child);
        }
      }
    };
    visit(block);
    return segments;
  }

  private blockOffsetAtPoint(
    block: HTMLDivElement,
    node: Node,
    offset: number,
  ): number {
    let total = 0;
    for (const segment of this.blockSegments(block)) {
      if (segment.node === node) {
        return total + Math.min(offset, segment.length);
      }
      total += segment.length;
    }

    const content = this.contentNodes(block);
    if (content.length === 0) return 0;
    const range = document.createRange();
    range.setStartBefore(content[0]);
    try {
      range.setEnd(node, offset);
    } catch {
      return 0;
    }
    return range.toString().length;
  }

  private rangeAtBlockOffset(
    block: HTMLDivElement,
    offset: number,
  ): Range {
    const range = document.createRange();
    const content = this.contentNodes(block);
    const segments = this.blockSegments(block);
    if (segments.length === 0) {
      if (content.length > 0) {
        range.setStartBefore(content[0]);
      } else {
        range.selectNodeContents(block);
      }
      range.collapse(true);
      return range;
    }

    let remaining = Math.max(0, offset);
    for (const segment of segments) {
      if (remaining <= segment.length) {
        if (segment.isBreak) {
          range.setStartBefore(segment.node);
          if (remaining > 0) range.setStartAfter(segment.node);
        } else {
          range.setStart(segment.node, remaining);
        }
        range.collapse(true);
        return range;
      }
      remaining -= segment.length;
    }

    range.setStartAfter(segments[segments.length - 1].node);
    range.collapse(true);
    return range;
  }

  private restoreSelection(
    snapshot: EditorSelectionSnapshot | null,
  ): void {
    if (!snapshot || !this.root) return;
    const blocks = this.getBlocks();
    const anchorBlock = blocks.find(
      (block) => block.dataset.blockId === snapshot.anchor.blockId,
    );
    const focusBlock = blocks.find(
      (block) => block.dataset.blockId === snapshot.focus.blockId,
    );
    if (!anchorBlock || !focusBlock) {
      this.root.focus();
      return;
    }
    const anchor = this.rangeAtBlockOffset(anchorBlock, snapshot.anchor.offset);
    const focus = this.rangeAtBlockOffset(focusBlock, snapshot.focus.offset);
    const selection = window.getSelection();
    if (!selection) return;
    try {
      selection.setBaseAndExtent(
        anchor.startContainer,
        anchor.startOffset,
        focus.startContainer,
        focus.startOffset,
      );
    } catch {
      selection.removeAllRanges();
      selection.addRange(focus);
    }
    focusBlock.scrollIntoView({ block: "nearest" });
  }

  private attachDragHandle(block: HTMLDivElement): void {
    if (this.options.singleBlock) return;
    if (
      Array.from(block.children).some((child) =>
        child.classList.contains("block-editor-drag-handle"),
      )
    ) {
      return;
    }
    const handle = document.createElement("span");
    handle.className = "block-editor-drag-handle";
    handle.contentEditable = "false";
    handle.draggable = false;
    handle.tabIndex = -1;
    handle.setAttribute("role", "button");
    handle.setAttribute("aria-label", "拖动调整块位置");
    handle.title = "拖动调整块位置";
    handle.innerHTML =
      '<svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="3" r="1.2" /><circle cx="7" cy="3" r="1.2" /><circle cx="3" cy="8" r="1.2" /><circle cx="7" cy="8" r="1.2" /><circle cx="3" cy="13" r="1.2" /><circle cx="7" cy="13" r="1.2" /></svg>';
    block.prepend(handle);
  }

  private removeDragHandle(block: HTMLDivElement): void {
    const handle = Array.from(block.children).find((child) =>
      child.classList.contains("block-editor-drag-handle"),
    );
    handle?.remove();
  }

  private getBlocks(): HTMLDivElement[] {
    if (!this.root) return [];
    return Array.from(this.root.children).filter(
      (child): child is HTMLDivElement =>
        child instanceof HTMLDivElement &&
        child.classList.contains("block-editor-block"),
    );
  }

  private contentNodes(block: HTMLDivElement): Node[] {
    return Array.from(block.childNodes).filter(
      (node) =>
        !(
          node instanceof Element &&
          node.classList.contains("block-editor-drag-handle")
        ),
    );
  }

  private nodeHasContent(node: Node): boolean {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent ?? "").length > 0;
    }
    if (node instanceof HTMLBRElement) return true;
    if (node instanceof Element) {
      return (
        (node.textContent ?? "").length > 0 ||
        node.querySelector("br") !== null
      );
    }
    return false;
  }

  private isBlockEmpty(block: HTMLDivElement): boolean {
    const nodes = this.contentNodes(block);
    return (
      nodes.length === 0 ||
      (nodes.length === 1 && nodes[0] instanceof HTMLBRElement) ||
      !nodes.some((node) => this.nodeHasContent(node))
    );
  }

  private stripEmptyLineBreak(block: HTMLDivElement): void {
    if (this.isBlockEmpty(block)) {
      this.contentNodes(block).forEach((node) => {
        node.parentNode?.removeChild(node);
      });
    }
  }

  private ensureBlockNotEmpty(block: HTMLDivElement): void {
    const nodes = this.contentNodes(block);
    if (nodes.some((node) => this.nodeHasContent(node))) return;
    nodes.forEach((node) => {
      node.parentNode?.removeChild(node);
    });
    block.append(document.createElement("br"));
  }

  private isCaretAtStart(block: HTMLDivElement, range: Range): boolean {
    const probe = document.createRange();
    probe.selectNodeContents(block);
    probe.setEnd(range.startContainer, range.startOffset);
    return probe.toString().length === 0;
  }

  private isCaretAtEnd(block: HTMLDivElement, range: Range): boolean {
    const probe = document.createRange();
    probe.selectNodeContents(block);
    probe.setStart(range.endContainer, range.endOffset);
    return probe.toString().length === 0;
  }

  private setCaret(block: HTMLDivElement, atStart: boolean): void {
    const range = document.createRange();
    range.selectNodeContents(block);
    range.collapse(atStart);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    block.scrollIntoView({ block: "nearest" });
  }

  private setCaretBeforeNode(node: Node, block: HTMLDivElement): void {
    const range = document.createRange();
    range.setStartBefore(node);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    block.scrollIntoView({ block: "nearest" });
  }

  private mergeIntoPreviousBlock(): boolean {
    const selection = window.getSelection();
    const block = this.blockFromSelection();
    if (
      !selection ||
      !block ||
      !selection.isCollapsed ||
      selection.rangeCount === 0
    ) {
      return false;
    }
    const range = selection.getRangeAt(0);
    if (!this.isCaretAtStart(block, range)) return false;

    const blocks = this.getBlocks();
    const index = blocks.indexOf(block);
    if (index <= 0) return false;
    const previous = blocks[index - 1];
    const empty = this.isBlockEmpty(block);
    let firstMoved: Node | null = null;

    this.removeDragHandle(block);
    if (!empty) {
      const moved = Array.from(block.childNodes);
      firstMoved = moved[0] ?? null;
      this.stripEmptyLineBreak(previous);
      previous.append(...moved);
    }
    block.remove();
    this.ensureBlockNotEmpty(previous);
    if (firstMoved) {
      this.setCaretBeforeNode(firstMoved, previous);
    } else {
      this.setCaret(previous, false);
    }
    this.emitChange();
    this.emitSelection();
    return true;
  }

  private mergeNextBlock(): boolean {
    const selection = window.getSelection();
    const block = this.blockFromSelection();
    if (
      !selection ||
      !block ||
      !selection.isCollapsed ||
      selection.rangeCount === 0
    ) {
      return false;
    }
    const range = selection.getRangeAt(0);
    if (!this.isCaretAtEnd(block, range)) return false;

    const blocks = this.getBlocks();
    const index = blocks.indexOf(block);
    if (index < 0 || index >= blocks.length - 1) return false;
    const next = blocks[index + 1];
    const nextEmpty = this.isBlockEmpty(next);

    this.removeDragHandle(next);
    if (!nextEmpty) {
      this.stripEmptyLineBreak(block);
      const moved = Array.from(next.childNodes);
      const first = moved[0] ?? null;
      block.append(...moved);
      next.remove();
      this.ensureBlockNotEmpty(block);
      if (first instanceof Node) {
        this.setCaretBeforeNode(first, block);
      } else {
        this.setCaret(block, false);
      }
    } else {
      next.remove();
      this.ensureBlockNotEmpty(block);
      this.setCaret(block, false);
    }
    block.scrollIntoView({ block: "nearest" });
    this.emitChange();
    this.emitSelection();
    return true;
  }

  private blockFromSelection(): HTMLDivElement | null {
    const selection = window.getSelection();
    if (!this.root || !selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (!this.root.contains(range.commonAncestorContainer)) return null;
    const startNode =
      range.startContainer.nodeType === Node.ELEMENT_NODE
        ? (range.startContainer as Element)
        : range.startContainer.parentElement;
    const block = startNode?.closest<HTMLDivElement>(".block-editor-block");
    if (!block || !this.root.contains(block)) return null;
    return block;
  }

  private splitBlock(): void {
    if (this.options.singleBlock) {
      this.insertLineBreak();
      return;
    }
    const selection = window.getSelection();
    const block = this.blockFromSelection();
    if (!selection || selection.rangeCount === 0 || !block) return;

    const range = selection.getRangeAt(0);
    if (!block.contains(range.endContainer)) return;

    this.removeDragHandle(block);
    range.deleteContents();
    range.collapse(true);

    const nextBlock = this.createBlockElement();
    block.after(nextBlock);

    const tail = document.createRange();
    tail.selectNodeContents(block);
    tail.setStart(range.startContainer, range.startOffset);
    const fragment = tail.extractContents();
    nextBlock.replaceChildren(fragment);
    if (!nextBlock.textContent && !nextBlock.querySelector("br")) {
      nextBlock.append(document.createElement("br"));
    }
    this.ensureBlockNotEmpty(block);
    this.attachDragHandle(block);
    this.attachDragHandle(nextBlock);

    const caret = document.createRange();
    const firstContent = nextBlock.childNodes[1];
    if (firstContent) {
      caret.setStart(firstContent, 0);
    } else {
      caret.selectNodeContents(nextBlock);
      caret.collapse(false);
    }
    caret.collapse(true);
    selection.removeAllRanges();
    selection.addRange(caret);
    nextBlock.scrollIntoView({ block: "nearest" });
    this.emitChange();
    this.emitSelection();
  }

  private insertLineBreak(): void {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !this.root) return;
    const range = selection.getRangeAt(0);
    if (!this.root.contains(range.commonAncestorContainer)) return;
    try {
      if (document.execCommand("insertLineBreak")) {
        this.emitChange();
        return;
      }
    } catch {
      // 回退到手动插入 <br>。
    }
    range.deleteContents();
    const br = document.createElement("br");
    range.insertNode(br);
    range.setStartAfter(br);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    this.emitChange();
  }

  private insertPlainText(text: string): void {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !this.root) return;
    const range = selection.getRangeAt(0);
    if (!this.root.contains(range.commonAncestorContainer)) return;
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    this.emitChange();
  }

  private emitSelection(hide = false): void {
    if (hide || !this.selectionListener) {
      this.selectionListener?.({
        rect: null,
        activeMarks: [],
      });
      return;
    }
    const selection = window.getSelection();
    if (
      !this.root ||
      !selection ||
      selection.rangeCount === 0 ||
      selection.isCollapsed
    ) {
      this.selectionListener({ rect: null, activeMarks: [] });
      return;
    }
    const range = selection.getRangeAt(0);
    if (
      !this.root.contains(range.startContainer) ||
      !this.root.contains(range.endContainer)
    ) {
      this.selectionListener({ rect: null, activeMarks: [] });
      return;
    }
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      this.selectionListener({ rect: null, activeMarks: [] });
      return;
    }
    this.selectionListener({
      rect: {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      },
      activeMarks: this.getActiveMarks(),
    });
  }

  private hasSelection(): boolean {
    const selection = window.getSelection();
    if (
      !this.root ||
      !selection ||
      selection.rangeCount === 0 ||
      selection.isCollapsed
    ) {
      return false;
    }
    const range = selection.getRangeAt(0);
    return (
      this.root.contains(range.startContainer) &&
      this.root.contains(range.endContainer)
    );
  }
}
