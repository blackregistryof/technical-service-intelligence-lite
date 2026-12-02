import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FaultCallList } from "@/components/faultcalls/FaultCallList";
import { LatestActionPreview } from "@/components/faultcalls/LatestActionPreview";
import { StatusFilter } from "@/components/faultcalls/StatusFilter";
import { createSyntheticRepository } from "@/lib/data/synthetic-repository";
import { countByStatus, filterByStatus, parseStatusFilter } from "@/lib/domain/filters";

const repository = createSyntheticRepository();
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const render = (node: React.ReactNode) => renderToStaticMarkup(<>{node}</>);
const ids = (html: string) => [...new Set(html.match(/WO-\d{5}/g) ?? [])];

/** Same steps as the Rikketeated page: search, count, then filter. */
async function listFor(query: string, staatus?: string) {
  const searchResult = await repository.listActiveFaultCalls(query);
  return {
    counts: countByStatus(searchResult),
    items: filterByStatus(searchResult, parseStatusFilter(staatus)),
  };
}

describe("LatestActionPreview", () => {
  const preview = async (id: string) => {
    const call = (await repository.listActiveFaultCalls(id))[0];
    return text(render(<LatestActionPreview latestVisit={call.latestVisit} />));
  };

  it("shows the latest action, its time and the visit result verbatim (S2 and S1)", async () => {
    const s2 = await preview("WO-27480");
    assert.ok(s2.startsWith("Viimane tegevus: Kontrollitud väljastusmoodulit ja kassette"), s2);
    assert.ok(s2.includes("21.10.2026 16:15"), s2);
    assert.ok(s2.endsWith("Viimase külastuse tulemus: Ootel – varuosa"), s2);
    assert.ok(!s2.includes("Logides on väljastusviga"), "the comment is not used in the list");

    // S1 shows its second (latest) visit.
    const s1 = await preview("WO-27455");
    assert.ok(s1.startsWith("Viimane tegevus: Kontrollitud lugeja ühendusi, uuendatud lugeja püsivara."), s1);
    assert.ok(s1.endsWith("Viimase külastuse tulemus: Ootel – varuosa"), s1);
  });

  it("uses the same neutral wording for every status and never calls the result a hold reason", async () => {
    for (const id of ["WO-27480", "WO-27455", "WO-27520", "WO-27495", "WO-27410"]) {
      const content = await preview(id);
      assert.ok(content.includes("Viimase külastuse tulemus: "), id);
      assert.ok(!/Ootelepaneku|Põhjus:/.test(content), id);
    }
    assert.ok((await preview("WO-27410")).endsWith("Viimase külastuse tulemus: Vajab korduskülastust"));
  });

  it("adds no text when the latest visit has no recorded result", () => {
    const content = text(
      render(
        <LatestActionPreview
          latestVisit={{ visitedAt: new Date("2026-10-22T10:00:00Z"), actions: "Kontrollitud.", outcome: null }}
        />,
      ),
    );
    assert.equal(content, "Viimane tegevus: Kontrollitud. 22.10.2026 13:00");
  });

  it("states when there are no visits", async () => {
    assert.equal(await preview("WO-27602"), "Tehnikukülastusi pole registreeritud");
  });
});

describe("FaultCallList", () => {
  it("renders the 9 active calls newest first", async () => {
    const { items } = await listFor("");
    assert.deepEqual(ids(render(<FaultCallList items={items} />)), [
      "WO-27602",
      "WO-27590",
      "WO-27570",
      "WO-27540",
      "WO-27520",
      "WO-27480",
      "WO-27495",
      "WO-27455",
      "WO-27410",
    ]);
  });

  it("shows ID, status, time, ATM, code, short description, latest visit result and links", async () => {
    const { items } = await listFor("WO-27455");
    const html = render(<FaultCallList items={items} />);
    const content = text(html);
    for (const expected of [
      "WO-27455",
      "Staatus: Ootel",
      "19.10.2026 17:30",
      "ATM-0102",
      "F-CARD-02",
      "Kaardilugeja tõrge",
      "Kaardilugeja jätab kaardi automaati kinni.",
      "Viimase külastuse tulemus: Ootel – varuosa",
    ]) {
      assert.ok(content.includes(expected), expected);
    }
    // Kept compact: no model, no comment text and no full history in the list.
    for (const excluded of ["Kassaline K5", "Püsivara uuendus ei aidanud.", "WO-25811"]) {
      assert.ok(!content.includes(excluded), excluded);
    }
    assert.match(html, /line-clamp-1/);
    assert.match(html, /href="\/rikketeated\/syn-wo-wo-27455"/);
    assert.match(html, /href="\/seadmed\/ATM-0102"/);
  });

  it("keeps the exact original description text of every call", async () => {
    const { items } = await listFor("");
    const content = text(render(<FaultCallList items={items} />));
    for (const call of items) assert.ok(content.includes(call.originalDescription), call.externalId);
  });

  it("never renders maintenance orders or closed calls", async () => {
    const content = text(render(<FaultCallList items={(await listFor("")).items} />));
    for (const excluded of ["WO-27610", "WO-27015", "WO-25390", "Hooldustöö", "Suletud"]) {
      assert.ok(!content.includes(excluded), excluded);
    }
  });

  it("does not show invented priority, severity or technician identifiers", async () => {
    const content = text(render(<FaultCallList items={(await listFor("")).items} />));
    assert.ok(!/prioriteet|kriitiline|kiireloomuline|raskusaste|T-\d{3}/i.test(content));
  });
});

describe("search and status filter together", () => {
  it("counts the full active list (9 = 5 + 4)", async () => {
    const { counts } = await listFor("");
    assert.deepEqual([counts.total, counts.OPEN, counts.HOLD], [9, 5, 4]);
  });

  it("filters to the 4 HOLD calls, newest first", async () => {
    const { items } = await listFor("", "HOLD");
    assert.deepEqual(items.map((c) => c.externalId), ["WO-27520", "WO-27480", "WO-27495", "WO-27455"]);
  });

  it("combines ATM search with the status filter and counts the search result", async () => {
    const atm0102 = await listFor("ATM-0102", "OPEN");
    assert.deepEqual([atm0102.counts.total, atm0102.counts.OPEN, atm0102.counts.HOLD], [2, 1, 1]);
    assert.deepEqual(atm0102.items.map((c) => c.externalId), ["WO-27590"]);

    const atm0106Hold = await listFor("ATM-0106", "HOLD");
    assert.deepEqual(atm0106Hold.items, []);
    assert.deepEqual([atm0106Hold.counts.OPEN, atm0106Hold.counts.HOLD], [2, 0]);
  });

  it("combines work-order search with the status filter", async () => {
    assert.deepEqual((await listFor("274", "HOLD")).items.map((c) => c.externalId), [
      "WO-27480",
      "WO-27495",
      "WO-27455",
    ]);
    assert.deepEqual((await listFor("274", "OPEN")).items.map((c) => c.externalId), ["WO-27410"]);
  });

  it("ignores an invalid status value", async () => {
    assert.equal((await listFor("", "CLOSED")).items.length, 9);
    assert.equal((await listFor("", "x")).items.length, 9);
  });
});

describe("StatusFilter", () => {
  it("renders counts, marks the selected option and keeps the search in links", async () => {
    const { counts } = await listFor("ATM-0101");
    const html = render(<StatusFilter counts={counts} selected="HOLD" query="ATM-0101" />);
    assert.equal(text(html), "Kõik : 2 Avatud : 1 Ootel : 1");
    assert.match(html, /href="\/rikketeated\?q=ATM-0101"/);
    assert.match(html, /href="\/rikketeated\?q=ATM-0101&amp;staatus=OPEN"/);
    assert.match(html, /aria-current="page"[^>]*>(?:(?!<\/a>).)*Ootel/);
    assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
  });

  it("keeps a non-default history window in its links and leaves out the 30-day default", async () => {
    const { counts } = await listFor("");
    const withWindow = render(<StatusFilter counts={counts} selected={null} query="" window={90} />);
    assert.match(withWindow, /href="\/rikketeated\?staatus=OPEN&amp;aken=90"/);
    const withDefault = render(<StatusFilter counts={counts} selected={null} query="" window={30} />);
    assert.match(withDefault, /href="\/rikketeated\?staatus=OPEN"/);
    assert.doesNotMatch(withDefault, /aken=/);
  });
});
