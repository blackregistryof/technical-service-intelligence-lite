import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSyntheticDataset } from "../../prisma/synthetic/dataset";
import { createSyntheticRepository } from "./data/synthetic-repository";
import { findEarlierSameCodeFaultCalls, HISTORY_WINDOW_DAYS, type HistoryWindowDays } from "./domain/history";
import type { WorkOrder } from "./domain/types";
import { buildHandoverSummary } from "./handover";
import {
  ILLUSTRATIVE_DRAFT_ORIGIN,
  illustrativeDraftFor,
  illustrativeDraftText,
} from "./study/illustrative-drafts";

const repository = createSyntheticRepository();

async function summaryFor(id: string, days: HistoryWindowDays = 30, override?: (w: WorkOrder) => WorkOrder) {
  const loaded = await repository.getWorkOrder(id);
  assert.ok(loaded, id);
  const workOrder = override ? override(loaded) : loaded;
  const history = await repository.getAtmHistory(workOrder.atm.atmNumber);
  const text = buildHandoverSummary(workOrder, findEarlierSameCodeFaultCalls(workOrder, history?.workOrders ?? [], days));
  return { workOrder, text, lines: text.split("\n") };
}

describe("handover summary: S2 WO-27480", () => {
  it("states the work order, ATM, description and latest visit verbatim with source IDs", async () => {
    const { workOrder, lines } = await summaryFor("syn-wo-wo-27480");
    const visit = workOrder.visits.at(-1)!;
    for (const expected of [
      "TEHNIKULE EDASTATAV KOKKUVÕTE (registreeritud andmed)",
      "Rikketeade: WO-27480 (allikas TSI-SYNTH, ID syn-wo-wo-27480)",
      "Automaat: ATM-0101, Kassaline K5",
      "Staatus: Ootel",
      "Registreeritud: 21.10.2026 11:50 (Eesti aeg)",
      "Rikkekood: F-DISP-01 – Sularaha väljastusmooduli tõrge",
      `Algne kirjeldus: ${workOrder.originalDescription}`,
      "Viimane tehnikukülastus (1/1): 21.10.2026 16:15",
      `- Tehtud tööd: ${visit.actions}`,
      `- Tehniku kommentaar: ${visit.originalComment}`,
      "- Viimase külastuse tulemus: Ootel – varuosa",
      "- Lahenduskood: Lahenduskood puudub",
    ]) {
      assert.ok(lines.includes(expected), expected);
    }
  });

  it("lists WO-27015 with its latest recorded visit in the 30-day window, and states the window", async () => {
    const { lines } = await summaryFor("syn-wo-wo-27480", 30);
    assert.ok(
      lines.includes(
        "Varasemad sama koodiga rikketeated (30 päeva enne võrdlusaega 21.10.2026 11:50; aken alates 21.09.2026 11:50):",
      ),
    );
    assert.ok(
      lines.includes(
        "- WO-27015 (syn-wo-wo-27015), Suletud, registreeritud 30.09.2026 14:05; " +
          "viimane külastus 03.10.2026 13:30: Vahetatud kasseti 3 andur, tehtud täielik test.; " +
          "tulemus: Lahendatud; lahenduskood: R-PART – Varuosa vahetus",
      ),
    );
  });

  it("follows the selected window: empty at 7 and 14 days, WO-27015 at 90 days", async () => {
    for (const days of HISTORY_WINDOW_DAYS) {
      const { text } = await summaryFor("syn-wo-wo-27480", days);
      assert.ok(text.includes(`(${days} päeva enne võrdlusaega 21.10.2026 11:50;`), String(days));
      assert.equal(text.includes("WO-27015"), days >= 30, String(days));
      assert.equal(text.includes("Valitud aknas ei ole sama koodiga (F-DISP-01)"), days < 30, String(days));
    }
    const seven = await summaryFor("syn-wo-wo-27480", 7);
    assert.ok(seven.text.includes("aken alates 14.10.2026 11:50"));
    assert.ok(!/WO-26102|WO-24811/.test((await summaryFor("syn-wo-wo-27480", 90)).text));
  });

  it("always carries the same-code caveat and the synthetic-data note", async () => {
    const { lines } = await summaryFor("syn-wo-wo-27480");
    assert.match(lines.at(-1)!, /^Märkus: sama rikkekood tähendab sama registreeritud koodi, mitte tõendatud ühist tehnilist põhjust\./);
    assert.match(lines.at(-1)!, /Andmed on sünteetilised/);
  });
});

describe("handover summary: S1 WO-27455", () => {
  it("shows the second visit as the latest and an empty window without a reliability claim", async () => {
    for (const days of HISTORY_WINDOW_DAYS) {
      const { text, lines } = await summaryFor("syn-wo-wo-27455", days);
      assert.ok(lines.includes("Viimane tehnikukülastus (2/2): 22.10.2026 12:10"), String(days));
      assert.ok(
        text.includes(
          "Valitud aknas ei ole sama koodiga (F-CARD-02) varasemaid rikketeateid. " +
            "See ei tähenda, et seade oleks töökindel või et rike ei võiks korduda.",
        ),
        String(days),
      );
      assert.ok(!text.includes("WO-25811"), "the older record is outside every window");
    }
  });
});

describe("handover summary: missing data is stated, never filled in", () => {
  it("states that a call has no visits", async () => {
    const { text, lines } = await summaryFor("syn-wo-wo-27602");
    assert.ok(lines.includes("Tehnikukülastusi ei ole registreeritud."));
    assert.ok(!text.includes("Viimane tehnikukülastus"));
  });

  it("states a missing comment (WO-27520)", async () => {
    const { lines } = await summaryFor("syn-wo-wo-27520");
    assert.ok(lines.includes("- Tehniku kommentaar: Kommentaar puudub"));
    assert.ok(lines.includes("- Viimase külastuse tulemus: Ootel – kolmas osapool"));
  });

  it("states a missing outcome, resolution code and fault code", async () => {
    const { lines } = await summaryFor("syn-wo-wo-27480", 30, (w) => ({
      ...w,
      faultCode: null,
      visits: w.visits.map((v) => ({ ...v, outcome: "  ", resolution: null, originalComment: null })),
    }));
    for (const expected of [
      "Rikkekood: Rikkekood puudub",
      "- Tehniku kommentaar: Kommentaar puudub",
      "- Viimase külastuse tulemus: Külastuse tulemust ei ole registreeritud",
      "- Lahenduskood: Lahenduskood puudub",
      "Rikkekood puudub, seega sama koodiga varasemaid rikketeateid ei otsitud.",
    ]) {
      assert.ok(lines.includes(expected), expected);
    }
  });

  it("uses only recorded values: every fault call's summary contains no unknown work-order numbers", async () => {
    const dataset = buildSyntheticDataset();
    const known = new Set(dataset.workOrders.map((w) => w.externalId));
    for (const w of dataset.workOrders.filter((x) => x.workType === "FAULT_CALL")) {
      const { text } = await summaryFor(w.id, 90);
      for (const id of text.match(/WO-\d{5}/g) ?? []) assert.ok(known.has(id), `${w.externalId}: ${id}`);
      assert.ok(!/prioriteet|diagnoos|tõenäoline põhjus|soovitame vahetada/i.test(text), w.externalId);
    }
  });
});

describe("illustrative instruction drafts", () => {
  it("exist only for the S1 and S2 scenario records", () => {
    const dataset = buildSyntheticDataset();
    const withDraft = dataset.workOrders.filter((w) => illustrativeDraftFor(w.id) !== null).map((w) => w.externalId);
    assert.deepEqual(withDraft.sort(), ["WO-27455", "WO-27480"]);
    assert.equal(illustrativeDraftFor("syn-wo-wo-27455")?.scenario, "S1");
    assert.equal(illustrativeDraftFor("syn-wo-wo-27480")?.scenario, "S2");
    assert.equal(illustrativeDraftFor("unknown"), null);
  });

  it("keep the label and origin statement in the copied text", () => {
    for (const id of ["syn-wo-wo-27455", "syn-wo-wo-27480"]) {
      const draft = illustrativeDraftFor(id)!;
      const text = illustrativeDraftText(draft);
      assert.ok(text.startsWith(`ILLUSTRATIIVNE JUHISE MUSTAND (uuringu stsenaarium ${draft.scenario}, ${draft.externalId})`));
      assert.ok(text.includes(ILLUSTRATIVE_DRAFT_ORIGIN));
      assert.match(ILLUSTRATIVE_DRAFT_ORIGIN, /Eelnevalt kirjutatud uuringu sisu/);
      assert.match(ILLUSTRATIVE_DRAFT_ORIGIN, /Ei ole tehisintellekti väljund ega kinnitatud remondijuhis/);
      assert.ok(text.includes(`1. ${draft.steps[0]}`));
    }
  });

  it("use neutral review and check prompts: no diagnosis, cause or spare-part recommendation", () => {
    for (const id of ["syn-wo-wo-27455", "syn-wo-wo-27480"]) {
      for (const step of illustrativeDraftFor(id)!.steps) {
        assert.ok(!/vaheta|asenda|telli |paigalda|põhjus on|põhjustab|diagnoos|kindlasti|tõenäoliselt/i.test(step), step);
      }
    }
    // S1 never implies reliability.
    assert.ok(illustrativeDraftFor("syn-wo-wo-27455")!.steps.some((s) => s.includes("See ei välista")));
  });
});
