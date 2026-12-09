import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { buildSyntheticDataset } from "../../../prisma/synthetic/dataset";
import { EarlierHistorySection } from "@/components/faultcalls/EarlierHistorySection";
import { FaultCallWorkspace } from "@/components/faultcalls/FaultCallWorkspace";
import { createSyntheticRepository } from "@/lib/data/synthetic-repository";
import { countByStatus, filterByStatus, parseStatusFilter } from "@/lib/domain/filters";
import { earlierHistoryWindow, findEarlierSameCodeFaultCalls, parseHistoryWindow } from "@/lib/domain/history";

const repository = createSyntheticRepository();
const dataset = buildSyntheticDataset();
const decode = (s: string) => s.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#x27;", "'");
const text = (html: string) => decode(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());

/** Renders the workspace exactly like the Rikketeated pages do. */
async function renderWorkspace({
  id,
  q = "",
  staatus,
  aken,
}: {
  id?: string;
  q?: string;
  staatus?: string;
  aken?: string;
}) {
  const status = parseStatusFilter(staatus);
  const window = parseHistoryWindow(aken);
  const searchResult = await repository.listActiveFaultCalls(q);
  const selected = id ? await repository.getWorkOrder(id) : null;
  const history = selected ? await repository.getAtmHistory(selected.atm.atmNumber) : null;
  const html = renderToStaticMarkup(
    <FaultCallWorkspace
      items={filterByStatus(searchResult, status)}
      counts={countByStatus(searchResult)}
      query={q}
      status={status}
      window={window}
      selected={selected}
      earlierHistory={selected ? findEarlierSameCodeFaultCalls(selected, history?.workOrders ?? [], window) : null}
    />,
  );
  return { html, content: text(html) };
}

const listHtml = (html: string) => {
  const start = html.indexOf('<ul class="divide-y');
  return start === -1 ? "" : html.slice(start, html.indexOf("</ul>", start) + 5);
};
const sectionHtml = (html: string, id: string) => {
  const start = html.indexOf(`aria-labelledby="${id}"`);
  return start === -1 ? "" : html.slice(start, html.indexOf("</section>", start));
};
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => decode(m[1]));

describe("workspace without a selection", () => {
  it("shows the list and an informative empty selection state, selecting nothing", async () => {
    const { html, content } = await renderWorkspace({});
    assert.ok(content.includes("Vali rikketeade nimekirjast"));
    assert.ok(content.includes("järjekord ei tähista prioriteeti"));
    assert.ok(!listHtml(html).includes('aria-current="page"'));
    assert.ok(!html.includes(">Valitud<")); // no selected-row label
    assert.ok(!html.includes('id="rikketeade-pealkiri"'));
    assert.match(html, /<h1 id="rikketeated-pealkiri"/);
  });

  it("links every row to its detail URL with the current search and filter", async () => {
    const { html } = await renderWorkspace({ q: "ATM-0101", staatus: "HOLD" });
    const rows = hrefs(listHtml(html)).filter((href) => href.startsWith("/rikketeated/"));
    assert.deepEqual(rows, ["/rikketeated/syn-wo-wo-27480?q=ATM-0101&staatus=HOLD"]);
  });
});

describe("workspace with a selected active call", () => {
  it("marks exactly the selected row with aria-current and a visible label", async () => {
    const { html } = await renderWorkspace({ id: "syn-wo-wo-27480" });
    const list = listHtml(html);
    assert.equal((list.match(/aria-current="page"/g) ?? []).length, 1);
    assert.match(list, /aria-current="page"[^>]*>WO-27480</);
    assert.equal((list.match(/>Valitud</g) ?? []).length, 1);
    assert.match(list, /border-l-blue-700/);
  });

  it("keeps the list, search and filter while showing the detail", async () => {
    const { html, content } = await renderWorkspace({ id: "syn-wo-wo-27480", q: "ATM-0101", staatus: "HOLD" });
    assert.match(html, /<form[^>]*action="\/rikketeated\/syn-wo-wo-27480"/);
    assert.match(html, /<input type="hidden" name="staatus" value="HOLD"\/>/);
    assert.ok(decode(html).includes('href="/rikketeated/syn-wo-wo-27480?q=ATM-0101&staatus=OPEN"'));
    assert.ok(decode(html).includes('href="/rikketeated?q=ATM-0101&staatus=HOLD"')); // mobile back link
    assert.ok(content.includes("Kuvatakse 1 ootel rikketeade otsingule „ATM-0101“."));
    assert.ok(content.includes("Rikketeade WO-27480"));
  });

  it("uses two columns: no separate ATM-context panel", async () => {
    const { html } = await renderWorkspace({ id: "syn-wo-wo-27480" });
    assert.ok(!html.includes("<aside"));
    assert.ok(!html.includes("Automaadi kontekst"));
    assert.match(html, /lg:grid-cols-\[minmax\(18rem,21rem\)_minmax\(0,1fr\)\]/);
  });
});

describe("detail order and recorded actions", () => {
  it("shows the current fault, then recorded actions, then the earlier history", async () => {
    const { content } = await renderWorkspace({ id: "syn-wo-wo-27480" });
    const positions = ["Praegune rike", "Tehnikukülastused (1)", "Varasemad sama rikkekoodiga rikketeated"].map((s) =>
      content.indexOf(s),
    );
    assert.ok(positions.every((p) => p > 0), JSON.stringify(positions));
    assert.deepEqual([...positions].sort((a, b) => a - b), positions);
    const current = content.slice(positions[0], positions[1]);
    for (const expected of ["Automaat ATM-0101 Kassaline K5", "Staatus", "F-DISP-01", "Algne kirjeldus"]) {
      assert.ok(current.includes(expected), expected);
    }
  });

  it("shows the latest visit result next to the status, and the latest comment verbatim", async () => {
    const { html, content } = await renderWorkspace({ id: "syn-wo-wo-27480" });
    const current = text(sectionHtml(html, "praegune-pealkiri"));
    assert.ok(current.includes("Staatus Staatus: Ootel Viimase külastuse tulemus Ootel – varuosa"), current);
    assert.ok(
      content.includes("Logides on väljastusviga kassetist 1. Vajalik kasseti vahetus, ootame varuosa tarnet."),
    );
  });

  it("shows the latest visit result of WO-27520 and labels its missing comment", async () => {
    const { html, content } = await renderWorkspace({ id: "syn-wo-wo-27520" });
    assert.ok(text(sectionHtml(html, "praegune-pealkiri")).includes("Viimase külastuse tulemus Ootel – kolmas osapool"));
    assert.ok(text(sectionHtml(html, "kylastused-pealkiri")).includes("Kommentaar puudub"));
    // The redundant completeness badges are gone; missing values are quiet text.
    assert.ok(!content.includes("Registreeritud ja puuduv info"));
    assert.ok(!html.includes("border-dashed border-slate-300"));
  });

  it("uses the same wording for every status, omits it without visits, and never claims a hold reason", async () => {
    const expected = {
      "syn-wo-wo-27015": "Viimase külastuse tulemus Lahendatud",
      "syn-wo-wo-27410": "Viimase külastuse tulemus Vajab korduskülastust",
    } as const;
    for (const [id, result] of Object.entries(expected)) {
      const { html } = await renderWorkspace({ id });
      assert.ok(text(sectionHtml(html, "praegune-pealkiri")).includes(result), id);
    }
    const noVisits = text(sectionHtml((await renderWorkspace({ id: "syn-wo-wo-27602" })).html, "praegune-pealkiri"));
    assert.ok(!noVisits.includes("Viimase külastuse tulemus"), "no row without visits");
    for (const id of ["syn-wo-wo-27480", "syn-wo-wo-27455", "syn-wo-wo-27520", "syn-wo-wo-27495"]) {
      const { content } = await renderWorkspace({ id });
      assert.ok(!/Ootelepaneku|Põhjus:/.test(content), id);
    }
  });

  it("shows the latest visit and keeps earlier visits in a collapsed toggle", async () => {
    const { html } = await renderWorkspace({ id: "syn-wo-wo-27015" });
    const visits = sectionHtml(html, "kylastused-pealkiri");
    const toggleAt = visits.indexOf("<details");
    assert.ok(toggleAt > 0);
    assert.doesNotMatch(visits, /<details[^>]*\sopen/);
    assert.ok(text(visits).includes("Varasemad külastused (2)"));
    // The latest visit (3/3) comes before the toggle; visits 1 and 2 are inside it.
    assert.ok(visits.indexOf("Tehnikukülastus 3/3") < toggleAt);
    assert.ok(visits.indexOf("Tehnikukülastus 1/3") > toggleAt);
    assert.ok(visits.indexOf("Tehnikukülastus 2/3") > toggleAt);
  });

  it("has no toggle when there is only one visit or none", async () => {
    for (const id of ["syn-wo-wo-27480", "syn-wo-wo-27602"]) {
      const { html } = await renderWorkspace({ id });
      assert.ok(!sectionHtml(html, "kylastused-pealkiri").includes("<details"), id);
    }
  });
});

describe("earlier same-code history in the workspace", () => {
  it("S2 WO-27480, default 30 days: WO-27015 with its latest recorded action", async () => {
    const { html } = await renderWorkspace({ id: "syn-wo-wo-27480", staatus: "HOLD" });
    const section = sectionHtml(html, "varasem-pealkiri");
    const content = text(section);
    for (const expected of [
      "Rikkekood F-DISP-01 Sularaha väljastusmooduli tõrge",
      "Võrdlusaeg 21.10.2026 11:50",
      "Ajaaken 30 päeva, alates 21.09.2026 11:50",
      "Leitud 1 rikketeade.",
      "WO-27015",
      "Vahetatud kasseti 3 andur, tehtud täielik test.",
      "(3 tehnikukülastust)",
      "R-PART",
      "Sama rikkekood ei tõenda ühist tehnilist põhjust.",
    ]) {
      assert.ok(content.includes(expected), expected);
    }
    for (const outside of ["WO-26102", "WO-24811", "WO-27480 "]) assert.ok(!content.includes(outside), outside);
    // The match opens in the workspace with the list state; the selected window is marked.
    assert.ok(hrefs(section).includes("/rikketeated/syn-wo-wo-27015?staatus=HOLD"));
    assert.match(section, /aria-current="page"[^>]*>30 päeva</);
  });

  it("S2 at 7 days: no match, stated without any reliability claim", async () => {
    const { html } = await renderWorkspace({ id: "syn-wo-wo-27480", aken: "7" });
    const content = text(sectionHtml(html, "varasem-pealkiri"));
    assert.ok(content.includes("Valitud 7 päeva aknas ei ole automaadil ATM-0101 varasemaid rikketeateid koodiga F-DISP-01."));
    assert.ok(content.includes("See ei tähenda, et seade oleks töökindel või et rike ei võiks korduda."));
    assert.ok(!content.includes("WO-27015"));
  });

  it("S1 WO-27455: no earlier same-code call in any window; points to the full history", async () => {
    for (const aken of ["7", "14", "30", "90"]) {
      const { html } = await renderWorkspace({ id: "syn-wo-wo-27455", aken });
      const section = sectionHtml(html, "varasem-pealkiri");
      const content = text(section);
      assert.ok(
        content.includes(`Valitud ${aken} päeva aknas ei ole automaadil ATM-0102 varasemaid rikketeateid koodiga F-CARD-02.`),
        aken,
      );
      assert.ok(content.includes("See ei tähenda, et seade oleks töökindel või et rike ei võiks korduda."), aken);
      assert.ok(content.includes("varasemad kirjed võivad olla väljaspool valitud akent."), aken);
      assert.ok(!content.includes("WO-25811"), "the older record is outside every window");
      assert.ok(hrefs(section).includes("/seadmed/ATM-0102"), aken);
      assert.ok(!/töökindel seade|usaldusväärne|ei ole kunagi|rikkevaba/i.test(content), aken);
    }
  });

  it("offers 7, 14, 30 and 90 days, keeping the list state; the 30-day default is not in the URL", async () => {
    const { html } = await renderWorkspace({ id: "syn-wo-wo-27480", q: "ATM-0101", staatus: "HOLD" });
    const links = hrefs(sectionHtml(html, "varasem-pealkiri"));
    for (const expected of [
      "/rikketeated/syn-wo-wo-27480?q=ATM-0101&staatus=HOLD&aken=7",
      "/rikketeated/syn-wo-wo-27480?q=ATM-0101&staatus=HOLD&aken=14",
      "/rikketeated/syn-wo-wo-27480?q=ATM-0101&staatus=HOLD",
      "/rikketeated/syn-wo-wo-27480?q=ATM-0101&staatus=HOLD&aken=90",
    ]) {
      assert.ok(links.includes(expected), expected);
    }
  });

  it("keeps a chosen window across list rows, the status filter and the search form", async () => {
    const { html } = await renderWorkspace({ id: "syn-wo-wo-27480", aken: "90" });
    const all = hrefs(html);
    assert.ok(all.includes("/rikketeated/syn-wo-wo-27455?aken=90"), "list row");
    assert.ok(all.includes("/rikketeated/syn-wo-wo-27480?staatus=HOLD&aken=90"), "status filter");
    assert.match(html, /<input type="hidden" name="aken" value="90"\/>/);
    assert.match(sectionHtml(html, "varasem-pealkiri"), /aria-current="page"[^>]*>90 päeva</);
  });

  it("explains that a call without a fault code is not matched", () => {
    const content = text(
      renderToStaticMarkup(
        <EarlierHistorySection
          history={{ kind: "no-fault-code", window: earlierHistoryWindow(new Date("2026-10-21T08:50:00Z"), 30) }}
          faultCode={null}
          atmNumber="ATM-0101"
          hrefForWindow={(days) => `/x?aken=${days}`}
          hrefForCall={(id) => `/x/${id}`}
        />,
      ),
    );
    assert.ok(content.includes("Kood puudub"));
    assert.ok(content.includes("Valitud rikketeatel ei ole rikkekoodi, seega sama koodiga varasemaid rikketeateid ei otsita."));
    assert.ok(!content.includes("Leitud"));
  });

  it("keeps window, code and result visible and the counting rules in a closed 'Kuidas arvestatakse?'", async () => {
    const { html } = await renderWorkspace({ id: "syn-wo-wo-27480" });
    const section = sectionHtml(html, "varasem-pealkiri");
    const detailsAt = section.indexOf("<details");
    assert.ok(detailsAt > 0);
    assert.doesNotMatch(section, /<details[^>]*\sopen/);
    const visible = text(section.slice(0, detailsAt));
    const rules = text(section.slice(detailsAt));
    for (const shown of ["Ajaaken 30 päeva", "F-DISP-01", "Leitud 1 rikketeade.", "Sama rikkekood ei tõenda ühist tehnilist põhjust."]) {
      assert.ok(visible.includes(shown), shown);
    }
    assert.ok(rules.startsWith("Kuidas arvestatakse?"));
    for (const moved of ["Eesti aeg", "Valitud rikketeade ja hilisemad kirjed ei kuulu siia", "Loendatakse töökäske, mitte tehnikukülastusi"]) {
      assert.ok(rules.includes(moved), moved);
      assert.ok(!visible.includes(moved), `${moved} is not repeated outside the details`);
    }
  });
});

describe("handover summary in the workspace", () => {
  const handoverHtml = (html: string) => {
    const start = html.indexOf("Tehnikule edastatav kokkuvõte");
    return start === -1 ? "" : html.slice(html.lastIndexOf("<details", start), html.indexOf("</details>", start) + 10);
  };
  const textareas = (html: string) => [...html.matchAll(/<textarea[^>]*>([\s\S]*?)<\/textarea>/g)].map((m) => decode(m[1]));

  it("is a closed, expandable block after the history, with a copyable factual summary", async () => {
    const { html } = await renderWorkspace({ id: "syn-wo-wo-27480" });
    const block = handoverHtml(html);
    assert.ok(block.startsWith("<details"));
    assert.doesNotMatch(block, /^<details[^>]*\sopen/);
    assert.ok(html.indexOf("Tehnikule edastatav kokkuvõte") > html.indexOf('id="varasem-pealkiri"'));
    const [summary] = textareas(block);
    assert.ok(summary.startsWith("TEHNIKULE EDASTATAV KOKKUVÕTE (registreeritud andmed)"));
    assert.ok(summary.includes("Rikketeade: WO-27480 (allikas TSI-SYNTH, ID syn-wo-wo-27480)"));
    assert.ok(summary.includes("- WO-27015 (syn-wo-wo-27015)"));
    assert.match(block, /<textarea[^>]*readOnly=""|<textarea[^>]*readonly=""/i);
    assert.match(block, />Kopeeri kokkuvõte</);
    assert.match(block, /role="status"[^>]*aria-live="polite"/);
  });

  it("follows the selected window", async () => {
    const [seven] = textareas(handoverHtml((await renderWorkspace({ id: "syn-wo-wo-27480", aken: "7" })).html));
    assert.ok(seven.includes("(7 päeva enne võrdlusaega 21.10.2026 11:50; aken alates 14.10.2026 11:50)"));
    assert.ok(!seven.includes("WO-27015"));
    const [ninety] = textareas(handoverHtml((await renderWorkspace({ id: "syn-wo-wo-27480", aken: "90" })).html));
    assert.ok(ninety.includes("- WO-27015 (syn-wo-wo-27015)"));
  });

  it("shows a separately labelled illustrative draft only for S1 and S2, with its origin statement", async () => {
    for (const [id, scenario] of [["syn-wo-wo-27455", "S1"], ["syn-wo-wo-27480", "S2"]] as const) {
      const block = handoverHtml((await renderWorkspace({ id })).html);
      const content = text(block);
      assert.ok(content.includes(`Illustratiivne juhise mustand (uuringu stsenaarium ${scenario})`), id);
      assert.ok(content.includes("Eelnevalt kirjutatud uuringu sisu. Ei ole tehisintellekti väljund ega kinnitatud remondijuhis"), id);
      const [summary, draft] = textareas(block);
      assert.ok(draft.startsWith(`ILLUSTRATIIVNE JUHISE MUSTAND (uuringu stsenaarium ${scenario}`), id);
      assert.ok(!summary.includes("ILLUSTRATIIVNE"), "the draft is never part of the factual summary");
      assert.match(block, />Kopeeri mustand</);
    }
    for (const id of ["syn-wo-wo-27520", "syn-wo-wo-27015", "syn-wo-wo-27602"]) {
      const block = handoverHtml((await renderWorkspace({ id })).html);
      assert.equal(textareas(block).length, 1, id);
      assert.ok(!text(block).includes("Illustratiivne"), id);
    }
  });
});

describe("selections outside the visible list", () => {
  it("explains a selection hidden by the status filter, keeping the detail", async () => {
    const { html, content } = await renderWorkspace({ id: "syn-wo-wo-27480", staatus: "OPEN" });
    assert.ok(content.includes("Valitud rikketeade WO-27480 ei vasta praegusele otsingule või filtrile."));
    assert.ok(html.includes('href="/rikketeated/syn-wo-wo-27480">Näita kõiki aktiivseid'));
    assert.ok(!listHtml(html).includes('aria-current="page"'));
    assert.ok(content.includes("Rikketeade WO-27480"));
  });

  it("keeps closed calls from device history accessible with a clear note", async () => {
    const { html, content } = await renderWorkspace({ id: "syn-wo-wo-27015" });
    assert.ok(content.includes("Valitud rikketeade WO-27015 on suletud ega kuulu aktiivsesse nimekirja."));
    assert.ok(content.includes("See rikketeade on suletud ega kuulu aktiivsete rikketeadete nimekirja."));
    assert.ok(content.includes("Tehnikukülastused (3)"));
    assert.ok(!listHtml(html).includes("WO-27015"));
  });
});

describe("detail content is complete and verbatim for every fault call", () => {
  const faultCalls = dataset.workOrders.filter((w) => w.workType === "FAULT_CALL");

  it("covers all 26 fault calls", () => {
    assert.equal(faultCalls.length, 26);
  });

  for (const workOrder of faultCalls) {
    it(`${workOrder.externalId}: description, every visit and comment`, async () => {
      const { content } = await renderWorkspace({ id: workOrder.id });
      const detail = content.slice(content.indexOf(`Rikketeade ${workOrder.externalId}`));
      assert.ok(detail.includes(workOrder.originalDescription), "description");
      const visits = dataset.technicianVisits.filter((v) => v.workOrderId === workOrder.id);
      assert.ok(detail.includes(`Tehnikukülastused (${visits.length})`), "visit count");
      for (const visit of visits) {
        assert.ok(detail.includes(visit.actions), visit.id);
        if (visit.originalComment) assert.ok(detail.includes(visit.originalComment), visit.id);
        else assert.ok(detail.includes("Kommentaar puudub"), visit.id);
      }
      assert.ok(!/prioriteet|kriitiline|kiireloomuline|raskusaste|T-\d{3}/i.test(content));
    });
  }
});
