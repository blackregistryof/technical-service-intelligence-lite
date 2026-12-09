"use client";

import { useId, useRef, useState } from "react";
import { focusRing } from "@/components/ui/styles";
import { COPY_STATUS_TEXT, copyToClipboard } from "@/lib/clipboard";

/**
 * Read-only text with a copy button. The text area always shows exactly what
 * is copied and can be selected by hand. The result is announced in a polite
 * live region; if the clipboard is unavailable, the text is selected so it
 * can be copied manually.
 */
export function CopyableText({
  text,
  label,
  buttonLabel = "Kopeeri",
}: {
  text: string;
  /** Accessible name of the text area. */
  label: string;
  buttonLabel?: string;
}) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const rows = Math.min(Math.max(text.split("\n").length, 4), 16);

  async function copy() {
    const ok = await copyToClipboard(text);
    setStatus(ok ? "copied" : "failed");
    if (!ok && area.current) {
      area.current.focus();
      area.current.select();
    }
  }

  return (
    <div className="space-y-2">
      <textarea
        ref={area}
        readOnly
        value={text}
        rows={rows}
        aria-label={label}
        aria-describedby={`${id}-status`}
        className={`block w-full resize-y rounded-md border border-slate-300 bg-slate-50 p-2 font-mono text-xs leading-5 text-slate-900 ${focusRing}`}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={copy}
          className={`rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800 ${focusRing}`}
        >
          {buttonLabel}
        </button>
        <p
          id={`${id}-status`}
          role="status"
          aria-live="polite"
          className={`text-sm ${status === "failed" ? "text-red-800" : "text-slate-700"}`}
        >
          {status === "idle" ? "" : COPY_STATUS_TEXT[status]}
        </p>
      </div>
    </div>
  );
}
