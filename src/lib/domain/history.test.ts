import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSyntheticRepository } from "../data/synthetic-repository";
import {
  DEFAULT_HISTORY_WINDOW_DAYS,
  devicePeriodView,
  earlierHistoryWindow,
  faultCodeOptions,
  filterDeviceHistory,
  findEarlierSameCodeFaultCalls,
  HISTORY_WINDOW_DAYS,
  normalizeDeviceFilters,
  parseDevicePeriod,
  parseHistoryWindow,
  sameLocalTimeDaysEarlier,
} from "./history";
import type { AtmHistory, WorkOrder, WorkType } from "./types";

const repository = createSyntheticRepository();
const history = async (atmNumber: string): Promise<AtmHistory> => {
  const result = await repository.getAtmHistory(atmNumber);
  assert.ok(result, atmNumber);
  return result;
};
const byExternalId = (h: AtmHistory, externalId: string): WorkOrder => {
  const found = h.workOrders.find((w) => w.externalId === externalId);
  assert.ok(found, externalId);
  return found;
};
const ids = (items: { externalId: string }[]) => items.map((w) => w.externalId);
const iso = (date: Date) => date.toISOString();

// Minimal records for boundary cases.
type Rec = {
  id: string;
  externalId: string;
  atm: { id: string };
  workType: WorkType;
  registeredAt: Date;
  faultCode: { code: string; description: string | null } | null;
  visits: { id: string }[];
};
const rec = (externalId: string, registeredAt: string, overrides: Partial<Rec> = {}): Rec => ({
  id: `id-${externalId}`,
  externalId,
  atm: { id: "atm-1" },
  workType: "FAULT_CALL",
  registeredAt: new Date(registeredAt),
  faultCode: { code: "F-DISP-01", description: null },
  visits: [],
  ...overrides,
});

describe("window parameters", () => {
  it("offers 7, 14, 30 and 90 days with 30 days as the default", () => {
    assert.deepEqual([...HISTORY_WINDOW_DAYS], [7, 14, 30, 90]);
    assert.equal(DEFAULT_HISTORY_WINDOW_DAYS, 30);
  });

  it("parses window and device-period URL values, falling back to 30", () => {
    assert.equal(parseHistoryWindow("7"), 7);
    assert.equal(parseHistoryWindow(" 90 "), 90);
    assert.equal(parseHistoryWindow(["14", "7"]), 14);
    for (const value of [undefined, "", "0", "31", "365", "-7", "7.0", "abc", "all"]) {
      assert.equal(parseHistoryWindow(value), 30, String(value));
    }
    assert.equal(parseDevicePeriod("all"), "all");
    assert.equal(parseDevicePeriod("ALL"), "all");
    assert.equal(parseDevicePeriod("14"), 14);
    assert.equal(parseDevicePeriod("x"), 30);
    assert.equal(parseDevicePeriod(undefined), 30);
  });
});

describe("local clock arithmetic (Europe/Tallinn)", () => {
  it("keeps the local clock time on ordinary days", () => {
    // 21.10.2026 11:50 EEST (UTC+3) → 14.10.2026 11:50 EEST.
    assert.equal(iso(sameLocalTimeDaysEarlier(new Date("2026-10-21T08:50:00Z"), 7)), "2026-10-14T08:50:00.000Z");
  });

  it("differs from days × 24 h across the autumn change (25.10.2026)", () => {
    // 25.10.2026 12:00 EET (UTC+2) → 18.10.2026 12:00 EEST (UTC+3) = 09:00 UTC, not 10:00 UTC.
    const result = sameLocalTimeDaysEarlier(new Date("2026-10-25T10:00:00Z"), 7);
    assert.equal(iso(result), "2026-10-18T09:00:00.000Z");
    assert.notEqual(result.getTime(), new Date("2026-10-25T10:00:00Z").getTime() - 7 * 86_400_000);
  });

  it("resolves a repeated autumn clock time to its second occurrence", () => {
    // 01.11.2026 03:30 EET → 25.10.2026 03:30, which occurs at 00:30 UTC (EEST) and 01:30 UTC (EET).
    assert.equal(iso(sameLocalTimeDaysEarlier(new Date("2026-11-01T01:30:00Z"), 7)), "2026-10-25T01:30:00.000Z");
  });

  it("moves a non-existent spring clock time one hour forward", () => {
    // 05.04.2026 03:30 EEST → 29.03.2026 03:30 does not exist (03:00 → 04:00); result 04:30 EEST.
    assert.equal(iso(sameLocalTimeDaysEarlier(new Date("2026-04-05T00:30:00Z"), 7)), "2026-03-29T01:30:00.000Z");
  });

  it("keeps milliseconds", () => {
    assert.equal(iso(sameLocalTimeDaysEarlier(new Date("2026-10-21T08:50:00.123Z"), 30)), "2026-09-21T08:50:00.123Z");
  });
});

describe("reference time of each view", () => {
  it("fault-call workspace: the selected call's registration time, exclusive end", () => {
    const registeredAt = new Date("2026-10-21T08:50:00Z");
    const window = earlierHistoryWindow(registeredAt, 30);
    assert.equal(iso(window.referenceTime), "2026-10-21T08:50:00.000Z");
    assert.equal(iso(window.start), "2026-09-21T08:50:00.000Z");
    assert.equal(window.timeZone, "Europe/Tallinn");
    assert.equal(window.days, 30);
    assert.equal(earlierHistoryWindow(registeredAt).days, 30, "default window");
  });

  it("device page: the end of the fixed reference date 25.10.2026 in Estonian time", () => {
    const view = devicePeriodView(30);
    assert.equal(view.referenceDate, "2026-10-25");
    assert.equal(iso(view.referenceTime), "2026-10-25T21:59:59.999Z");
    assert.ok(view.period);
    assert.equal(view.period.startDay, "2026-09-26");
    assert.equal(iso(view.period.start), "2026-09-25T21:00:00.000Z"); // 26.09 00:00 EEST
    assert.equal(iso(view.period.end), "2026-10-25T21:59:59.999Z"); // 25.10 23:59:59.999 EET
    assert.equal(devicePeriodView().option, 30, "default period");

    const expectedStartDays = { 7: "2026-10-19", 14: "2026-10-12", 90: "2026-07-28" } as const;
    for (const [days, startDay] of Object.entries(expectedStartDays)) {
      assert.equal(devicePeriodView(Number(days) as 7 | 14 | 90).period?.startDay, startDay, days);
    }
    const all = devicePeriodView("all");
    assert.equal(all.period, null);
    assert.equal(iso(all.referenceTime), "2026-10-25T21:59:59.999Z");
  });
});

describe("earlier same-code fault calls: rules", () => {
  const current = rec("CUR", "2026-10-21T08:50:00Z", { visits: [{ id: "v" }] });

  it("includes a call exactly at the window start and excludes one a millisecond earlier", () => {
    const atStart = rec("START", "2026-09-21T08:50:00.000Z");
    const justBefore = rec("BEFORE", "2026-09-21T08:49:59.999Z");
    const result = findEarlierSameCodeFaultCalls(current, [current, atStart, justBefore], 30);
    assert.equal(result.kind, "matches");
    assert.deepEqual(result.kind === "matches" && ids(result.calls), ["START"]);
  });

  it("excludes the current call, calls at its registration time and later records", () => {
    const sameTime = rec("SAME-TIME", "2026-10-21T08:50:00.000Z");
    const later = rec("LATER", "2026-10-21T08:50:00.001Z");
    const muchLater = rec("MUCH-LATER", "2026-10-25T07:35:00Z");
    const currentWithEarlierDate = { ...current, registeredAt: new Date("2026-10-01T00:00:00Z") };
    const result = findEarlierSameCodeFaultCalls(current, [currentWithEarlierDate, sameTime, later, muchLater], 90);
    assert.deepEqual(result.kind === "matches" && result.calls, []);
  });

  it("matches only the same ATM, fault calls and the exact recorded code", () => {
    const candidates = [
      rec("MATCH", "2026-10-10T10:00:00Z"),
      rec("OTHER-ATM", "2026-10-11T10:00:00Z", { atm: { id: "atm-2" } }),
      rec("MAINTENANCE", "2026-10-12T10:00:00Z", { workType: "MAINTENANCE" }),
      rec("OTHER-CODE", "2026-10-13T10:00:00Z", { faultCode: { code: "F-CARD-02", description: null } }),
      rec("LOWER-CASE", "2026-10-14T10:00:00Z", { faultCode: { code: "f-disp-01", description: null } }),
      rec("NO-CODE", "2026-10-15T10:00:00Z", { faultCode: null }),
    ];
    const result = findEarlierSameCodeFaultCalls(current, candidates, 30);
    assert.equal(result.kind === "matches" && result.faultCode, "F-DISP-01");
    assert.deepEqual(result.kind === "matches" && ids(result.calls), ["MATCH"]);
  });

  it("returns matches newest first", () => {
    const result = findEarlierSameCodeFaultCalls(
      current,
      [rec("OLD", "2026-09-25T10:00:00Z"), rec("NEW", "2026-10-20T10:00:00Z"), rec("MID", "2026-10-05T10:00:00Z")],
      30,
    );
    assert.deepEqual(result.kind === "matches" && ids(result.calls), ["NEW", "MID", "OLD"]);
  });

  it("counts work orders, not technician visits", () => {
    const withVisits = rec("THREE-VISITS", "2026-10-10T10:00:00Z", { visits: [{ id: "a" }, { id: "b" }, { id: "c" }] });
    const result = findEarlierSameCodeFaultCalls(current, [withVisits], 30);
    assert.equal(result.kind === "matches" && result.calls.length, 1);
  });

  it("reports a selected call without a fault code instead of matching anything", () => {
    const noCode = { ...current, faultCode: null };
    const result = findEarlierSameCodeFaultCalls(noCode, [rec("ANY", "2026-10-10T10:00:00Z", { faultCode: null })], 30);
    assert.equal(result.kind, "no-fault-code");
    assert.equal(iso(result.window.referenceTime), "2026-10-21T08:50:00.000Z");
    const blankCode = { ...current, faultCode: { code: "", description: null } };
    assert.equal(findEarlierSameCodeFaultCalls(blankCode, [], 30).kind, "no-fault-code");
    const maintenance = { ...current, workType: "MAINTENANCE" as const };
    assert.equal(findEarlierSameCodeFaultCalls(maintenance, [rec("X", "2026-10-10T10:00:00Z")], 30).kind, "no-fault-code");
  });

  it("uses the local-time window start across the autumn change", () => {
    // Selected 25.10.2026 12:00 EET; 7-day window starts 18.10.2026 12:00 EEST (09:00 UTC).
    const selected = rec("SEL", "2026-10-25T10:00:00Z");
    const atLocalStart = rec("LOCAL-START", "2026-10-18T09:00:00Z");
    const inNaiveGap = rec("NAIVE-GAP", "2026-10-18T09:30:00Z");
    const beforeStart = rec("BEFORE-START", "2026-10-18T08:59:59.999Z");
    const result = findEarlierSameCodeFaultCalls(selected, [atLocalStart, inNaiveGap, beforeStart], 7);
    assert.deepEqual(result.kind === "matches" && ids(result.calls), ["NAIVE-GAP", "LOCAL-START"]);
  });
});

describe("study scenarios with the synthetic records", () => {
  it("S2 WO-27480: no match at 7 and 14 days, WO-27015 at 30 and 90 days", async () => {
    const atm = await history("ATM-0101");
    const s2 = byExternalId(atm, "WO-27480");
    assert.equal(s2.status, "HOLD");
    assert.equal(s2.faultCode?.code, "F-DISP-01");
    assert.equal(iso(s2.registeredAt), "2026-10-21T08:50:00.000Z"); // 21.10.2026 11:50 Estonian time

    const expected = { 7: [], 14: [], 30: ["WO-27015"], 90: ["WO-27015"] } as const;
    for (const days of HISTORY_WINDOW_DAYS) {
      const result = findEarlierSameCodeFaultCalls(s2, atm.workOrders, days);
      assert.equal(result.kind, "matches", String(days));
      assert.deepEqual(result.kind === "matches" && ids(result.calls), [...expected[days]], `${days} days`);
    }

    // The 30-day match has recorded technician actions, and counts once despite three visits.
    const match = byExternalId(atm, "WO-27015");
    assert.equal(match.visits.length, 3);
    assert.ok(match.visits.every((v) => v.actions.trim().length > 0));

    // Older same-code calls stay in the full history but fall outside the 90-day window.
    const window90 = earlierHistoryWindow(s2.registeredAt, 90);
    assert.equal(iso(window90.start), "2026-07-23T08:50:00.000Z"); // 23.07.2026 11:50 EEST
    for (const older of ["WO-26102", "WO-24811"]) {
      const w = byExternalId(atm, older);
      assert.equal(w.faultCode?.code, "F-DISP-01", older);
      assert.ok(w.registeredAt < window90.start, older);
    }
  });

  it("S1 WO-27455: no earlier same-code call in any window; the older record stays in the full history", async () => {
    const atm = await history("ATM-0102");
    const s1 = byExternalId(atm, "WO-27455");
    assert.equal(s1.status, "HOLD");
    assert.equal(s1.faultCode?.code, "F-CARD-02");
    assert.equal(iso(s1.registeredAt), "2026-10-19T14:30:00.000Z"); // 19.10.2026 17:30 Estonian time

    for (const days of HISTORY_WINDOW_DAYS) {
      const result = findEarlierSameCodeFaultCalls(s1, atm.workOrders, days);
      assert.equal(result.kind, "matches", String(days));
      assert.deepEqual(result.kind === "matches" && result.calls, [], `${days} days`);
    }

    // Not a reliability claim: the device has another-code fault call in the 30-day window …
    const window30 = earlierHistoryWindow(s1.registeredAt, 30);
    const otherCode = byExternalId(atm, "WO-27210");
    assert.equal(otherCode.faultCode?.code, "F-COMM-04");
    assert.ok(otherCode.registeredAt >= window30.start && otherCode.registeredAt < window30.referenceTime);

    // … and an older same-code call that only the full history shows.
    const older = byExternalId(atm, "WO-25811");
    assert.equal(older.faultCode?.code, "F-CARD-02");
    assert.ok(older.registeredAt < earlierHistoryWindow(s1.registeredAt, 90).start);
    const fullHistory = filterDeviceHistory(atm.workOrders, { period: null, faultCode: "F-CARD-02", workType: null });
    assert.deepEqual(ids(fullHistory.items), ["WO-27455", "WO-25811"]);
  });
});

describe("device period and filters", () => {
  it("counts fault-call work orders per period, never maintenance or visits (ATM-0101)", async () => {
    const atm = await history("ATM-0101");
    const expected = { 7: 2, 14: 2, 30: 3, 90: 3, all: 5 } as const;
    for (const option of [7, 14, 30, 90, "all"] as const) {
      const result = filterDeviceHistory(atm.workOrders, { period: devicePeriodView(option).period, faultCode: null, workType: null });
      assert.equal(result.faultCallCount, expected[option], String(option));
    }
    const thirty = filterDeviceHistory(atm.workOrders, { period: devicePeriodView(30).period, faultCode: null, workType: null });
    assert.deepEqual(ids(thirty.items), ["WO-27602", "WO-27480", "WO-27015"]);
    assert.equal(thirty.items.reduce((sum, w) => sum + w.visits.length, 0), 4, "4 visits, still 3 fault calls");

    const all = filterDeviceHistory(atm.workOrders, { period: null, faultCode: null, workType: null });
    assert.equal(all.items.length, 6);
    assert.equal(all.faultCallCount, 5, "the maintenance order WO-25390 is listed but not counted");
    assert.ok(ids(all.items).includes("WO-25390"));
  });

  it("applies period boundaries inclusively at both ends", () => {
    const period = devicePeriodView(30).period;
    const records = [
      rec("AT-START", "2026-09-25T21:00:00.000Z"),
      rec("BEFORE-START", "2026-09-25T20:59:59.999Z"),
      rec("AT-END", "2026-10-25T21:59:59.999Z"),
      rec("AFTER-END", "2026-10-25T22:00:00.000Z"),
    ];
    assert.deepEqual(ids(filterDeviceHistory(records, { period, faultCode: null, workType: null }).items), ["AT-START", "AT-END"]);
  });

  it("combines fault-code and work-type filters unambiguously", async () => {
    const atm = await history("ATM-0101");
    const period = devicePeriodView(30).period;

    const byCode = filterDeviceHistory(atm.workOrders, { period, faultCode: "F-DISP-01", workType: null });
    assert.deepEqual(ids(byCode.items), ["WO-27480", "WO-27015"]);
    assert.equal(byCode.faultCallCount, 2);
    assert.equal(byCode.maintenanceHiddenByCode, false, "no maintenance in this period");

    const allCode = filterDeviceHistory(atm.workOrders, { period: null, faultCode: "F-DISP-01", workType: null });
    assert.deepEqual(ids(allCode.items), ["WO-27480", "WO-27015", "WO-26102", "WO-24811"]);
    assert.equal(allCode.maintenanceHiddenByCode, true, "WO-25390 is hidden by the code filter");

    const faultCallsWithCode = filterDeviceHistory(atm.workOrders, { period: null, faultCode: "F-DISP-01", workType: "FAULT_CALL" });
    assert.equal(faultCallsWithCode.maintenanceHiddenByCode, false, "maintenance is hidden by the work type, not the code");

    // Choosing maintenance clears the fault code.
    const maintenance = filterDeviceHistory(atm.workOrders, { period: null, faultCode: "F-DISP-01", workType: "MAINTENANCE" });
    assert.equal(maintenance.filters.faultCode, null);
    assert.deepEqual(ids(maintenance.items), ["WO-25390"]);
    assert.equal(maintenance.faultCallCount, 0);

    assert.deepEqual(normalizeDeviceFilters({ period: null, faultCode: "  ", workType: null }).faultCode, null);
  });

  it("keeps the input order and lists fault-code options from fault calls only", async () => {
    const atm = await history("ATM-0102");
    const result = filterDeviceHistory(atm.workOrders, { period: null, faultCode: null, workType: null });
    assert.deepEqual(ids(result.items), ids(atm.workOrders));
    assert.deepEqual(
      faultCodeOptions(atm.workOrders).map((c) => c.code),
      ["F-CARD-02", "F-COMM-04", "F-SCRN-07"],
    );
  });
});
