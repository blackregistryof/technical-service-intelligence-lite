// Clipboard writing with an explicit result, so the UI can report success or
// fall back to manual selection. The browser may refuse (no permission,
// insecure context, unsupported API); that is reported as false, never thrown.

type ClipboardWriter = { writeText(text: string): Promise<void> };

export async function copyToClipboard(
  text: string,
  clipboard: ClipboardWriter | undefined = globalThis.navigator?.clipboard,
): Promise<boolean> {
  if (!clipboard || typeof clipboard.writeText !== "function") return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const COPY_STATUS_TEXT = {
  copied: "Kopeeritud lõikelauale.",
  failed: "Kopeerimine ebaõnnestus. Tekst on valitud – kopeeri see käsitsi (Ctrl+C või Cmd+C).",
} as const;
