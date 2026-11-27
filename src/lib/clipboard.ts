import { documentToText } from "../editor/document";
import type { NoteContent } from "../types";

/** 取笔记的可复制正文，优先使用已派生的纯文本。 */
export function copyTextFromContent(content: NoteContent): string {
  if (typeof content.text === "string" && content.text !== "") {
    return content.text;
  }
  if (content.doc) return documentToText(content.doc);
  return "";
}

function fallbackCopy(text: string): boolean {
  const previousActive =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  } finally {
    textarea.remove();
    previousActive?.focus({ preventScroll: true });
  }
  return copied;
}

export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // WebView 权限或非安全上下文时回退。
    }
  }
  return fallbackCopy(text);
}
