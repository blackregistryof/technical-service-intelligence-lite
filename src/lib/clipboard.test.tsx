import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CopyableText } from "@/components/faultcalls/CopyableText";
import { COPY_STATUS_TEXT, copyToClipboard } from "./clipboard";

describe("copyToClipboard", () => {
  it("writes the exact text and reports success", async () => {
    const written: string[] = [];
    const ok = await copyToClipboard("Rida 1\nRida 2", { writeText: async (t) => void written.push(t) });
    assert.equal(ok, true);
    assert.deepEqual(written, ["Rida 1\nRida 2"]);
  });

  it("reports failure when the browser refuses, instead of throwing", async () => {
    const ok = await copyToClipboard("x", {
      writeText: async () => {
        throw new DOMException("denied", "NotAllowedError");
      },
    });
    assert.equal(ok, false);
  });

  it("reports failure when no clipboard API is available", async () => {
    assert.equal(await copyToClipboard("x", undefined), false);
    assert.equal(await copyToClipboard("x", {} as never), false);
  });

  it("has Estonian success and manual-copy fallback messages", () => {
    assert.equal(COPY_STATUS_TEXT.copied, "Kopeeritud lõikelauale.");
    assert.match(COPY_STATUS_TEXT.failed, /^Kopeerimine ebaõnnestus\. Tekst on valitud – kopeeri see käsitsi/);
  });
});

describe("CopyableText", () => {
  it("shows the exact text in a labelled read-only text area with a button and a polite status", () => {
    const html = renderToStaticMarkup(<CopyableText text={"A & B\nC"} label="Kokkuvõte" buttonLabel="Kopeeri kokkuvõte" />);
    assert.match(html, /<textarea[^>]*readOnly=""[^>]*aria-label="Kokkuvõte"/i);
    assert.match(html, /<textarea[^>]*>A &amp; B\nC<\/textarea>/);
    assert.match(html, /<button type="button"[^>]*>Kopeeri kokkuvõte<\/button>/);
    const describedBy = html.match(/aria-describedby="([^"]+)"/)?.[1];
    assert.ok(describedBy);
    assert.match(html, new RegExp(`id="${describedBy}" role="status" aria-live="polite"`));
  });
});
