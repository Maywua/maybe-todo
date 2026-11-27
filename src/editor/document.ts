import type {
  BlockDocument,
  InlineMark,
  NoteContent,
  TextBlock,
  TextSpan,
} from "../types";

const MARK_ORDER: InlineMark[] = ["bold", "italic", "underline", "strike"];

export function newBlockId(): string {
  const cryptoApi = globalThis.crypto as Crypto & {
    randomUUID?: () => string;
  };
  if (typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  return `block-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

export function createEmptyDocument(): BlockDocument {
  return {
    version: 1,
    blocks: [{ id: newBlockId(), type: "text", spans: [] }],
  };
}

export function emptyTextBlock(): TextBlock {
  return { id: newBlockId(), type: "text", spans: [] };
}

function normalizeMarks(marks: InlineMark[]): InlineMark[] {
  return MARK_ORDER.filter((mark) => marks.includes(mark));
}

function sameMarks(left: InlineMark[], right: InlineMark[]): boolean {
  return (
    left.length === right.length &&
    left.every((mark, index) => mark === right[index])
  );
}

export function normalizeSpans(spans: TextSpan[] | undefined): TextSpan[] {
  const result: TextSpan[] = [];
  for (const span of spans ?? []) {
    const text = span.text ?? "";
    if (!text) continue;
    const marks = normalizeMarks(span.marks ?? []);
    const last = result[result.length - 1];
    if (last && sameMarks(last.marks, marks)) {
      last.text += text;
    } else {
      result.push({ text, marks });
    }
  }
  return result;
}

export function normalizeDocument(document: BlockDocument): BlockDocument {
  const blocks: TextBlock[] = [];
  const seen = new Set<string>();
  for (const block of document.blocks ?? []) {
    const id =
      typeof block.id === "string" && block.id && !seen.has(block.id)
        ? block.id
        : newBlockId();
    seen.add(id);
    blocks.push({
      id,
      type: "text",
      spans: normalizeSpans(block.spans),
    });
  }
  return {
    version: 1,
    blocks: blocks.length ? blocks : createEmptyDocument().blocks,
  };
}

export function singleBlockDocument(document: BlockDocument): BlockDocument {
  const normalized = normalizeDocument(document);
  if (normalized.blocks.length <= 1) return normalized;
  return {
    version: 1,
    blocks: [
      {
        id: newBlockId(),
        type: "text",
        spans: normalizeSpans([
          { text: documentToText(normalized), marks: [] },
        ]),
      },
    ],
  };
}

function documentFromPlainText(text: string): BlockDocument {
  const normalized = text.replace(/\r\n?/g, "\n");
  if (normalized === "") return createEmptyDocument();
  return {
    version: 1,
    blocks: normalized.split("\n").map((line) => ({
      id: newBlockId(),
      type: "text" as const,
      spans: line ? [{ text: line, marks: [] }] : [],
    })),
  };
}

export function documentFromContent(
  content: NoteContent | null | undefined,
): BlockDocument {
  if (
    content?.doc &&
    Array.isArray(content.doc.blocks) &&
    content.doc.blocks.length > 0
  ) {
    return normalizeDocument(content.doc);
  }
  return documentFromPlainText(content?.text ?? "");
}

export function documentToText(document: BlockDocument): string {
  return document.blocks
    .map((block) => block.spans.map((span) => span.text).join(""))
    .join("\n");
}

export function contentFromDocument(document: BlockDocument): NoteContent {
  const normalized = normalizeDocument(document);
  return {
    version: 2,
    format: "blocks",
    text: documentToText(normalized),
    doc: normalized,
  };
}

export function isContentEmpty(content: NoteContent | null | undefined): boolean {
  if (!content) return true;
  if (content.doc) {
    return documentToText(content.doc).trim() === "";
  }
  const hasTodoText = (content.items ?? []).some(
    (item) => (item.text ?? "").trim() !== "",
  );
  return (content.text ?? "").trim() === "" && !hasTodoText;
}
