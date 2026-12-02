// V0.2 history rules: the earlier same-code history of a selected fault call
// and the device-level period and filters. Pure functions: no I/O, no clock,
// no UI or database access. Calendar days and clock times are those of
// Europe/Tallinn; comparisons use exact instants.
//
// A matching fault code means that the same code was recorded. It is not
// evidence of a common technical cause, and an empty result is not evidence
// that the device is reliable.

import {
  addDays,
  ANALYSIS_TIME_ZONE,
  byRegisteredAtDesc,
  periodEndingOn,
  REFERENCE_DATE,
  zoneOffsetMs,
} from "./analysis";
import type { AnalysisPeriod, CodeRef, WorkType } from "./types";

type SearchParam = string | string[] | undefined;

const firstValue = (value: SearchParam) => (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

// ---------------------------------------------------------------------------
// Window lengths

/** Selectable history windows in calendar days. */
export const HISTORY_WINDOW_DAYS = [7, 14, 30, 90] as const;
export type HistoryWindowDays = (typeof HISTORY_WINDOW_DAYS)[number];
/** Study test window and default in both the fault-call workspace and the device page. */
export const DEFAULT_HISTORY_WINDOW_DAYS: HistoryWindowDays = 30;

const isWindowDays = (value: number): value is HistoryWindowDays =>
  (HISTORY_WINDOW_DAYS as readonly number[]).includes(value);

/** Parses a window length from a URL parameter; anything else means the 30-day default. */
export function parseHistoryWindow(value: SearchParam): HistoryWindowDays {
  const raw = firstValue(value);
  const days = /^\d+$/.test(raw) ? Number(raw) : NaN;
  return isWindowDays(days) ? days : DEFAULT_HISTORY_WINDOW_DAYS;
}

// ---------------------------------------------------------------------------
// Local clock arithmetic

function localParts(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const value = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    isoDay: `${value("year")}-${value("month")}-${value("day")}`,
    hour: Number(value("hour")),
    minute: Number(value("minute")),
    second: Number(value("second")),
    millisecond: instant.getUTCMilliseconds(),
  };
}

/**
 * The same local clock time `days` calendar days earlier. Across a
 * daylight-saving change this differs from subtracting days × 24 h by one hour.
 * A clock time that does not exist on the target day (spring change) moves one
 * hour forward; a clock time that occurs twice (autumn change) resolves to its
 * second occurrence.
 */
export function sameLocalTimeDaysEarlier(
  instant: Date,
  days: number,
  timeZone: string = ANALYSIS_TIME_ZONE,
): Date {
  const local = localParts(instant, timeZone);
  const [year, month, day] = addDays(local.isoDay, -days).split("-").map(Number);
  const wallClockAsUtc = Date.UTC(year, month - 1, day, local.hour, local.minute, local.second, local.millisecond);
  // Two passes, as in startOfDayInZone, so the offset of the target day is used.
  let result = wallClockAsUtc - zoneOffsetMs(wallClockAsUtc, timeZone);
  result = wallClockAsUtc - zoneOffsetMs(result, timeZone);
  return new Date(result);
}

// ---------------------------------------------------------------------------
// Fault-call workspace: earlier same-code history

/**
 * The window before a selected fault call. The reference time is the call's
 * registration time; the window starts at the same local clock time `days`
 * calendar days earlier. Start inclusive, reference time exclusive.
 */
export type EarlierHistoryWindow = {
  days: HistoryWindowDays;
  timeZone: string;
  /** Inclusive start. */
  start: Date;
  /** Exclusive end: the selected call's registration time. */
  referenceTime: Date;
};

export function earlierHistoryWindow(
  referenceTime: Date,
  days: HistoryWindowDays = DEFAULT_HISTORY_WINDOW_DAYS,
  timeZone: string = ANALYSIS_TIME_ZONE,
): EarlierHistoryWindow {
  return {
    days,
    timeZone,
    start: sameLocalTimeDaysEarlier(referenceTime, days, timeZone),
    referenceTime: new Date(referenceTime),
  };
}

export function isInEarlierWindow(date: Date, window: EarlierHistoryWindow): boolean {
  return date >= window.start && date < window.referenceTime;
}

/** The fields the rules read from a work order (domain WorkOrder satisfies this). */
type HistoryRecord = {
  id: string;
  atm: { id: string };
  workType: WorkType;
  registeredAt: Date;
  faultCode: CodeRef | null;
};

export type EarlierSameCodeHistory<T> =
  | {
      /** The selected call has no recorded fault code, so nothing can be matched. */
      kind: "no-fault-code";
      window: EarlierHistoryWindow;
    }
  | {
      kind: "matches";
      window: EarlierHistoryWindow;
      /** The selected call's recorded fault code, used for exact matching. */
      faultCode: string;
      /** Matching earlier fault calls (work orders, not visits), newest first. Empty if none. */
      calls: T[];
    };

/**
 * Earlier fault calls on the same ATM with exactly the same recorded fault
 * code, registered within the window before the selected call. The selected
 * call itself, records registered at or after its registration time,
 * maintenance orders, other ATMs and calls without a fault code are excluded.
 */
export function findEarlierSameCodeFaultCalls<T extends HistoryRecord>(
  current: HistoryRecord,
  candidates: readonly T[],
  days: HistoryWindowDays = DEFAULT_HISTORY_WINDOW_DAYS,
  timeZone: string = ANALYSIS_TIME_ZONE,
): EarlierSameCodeHistory<T> {
  const window = earlierHistoryWindow(current.registeredAt, days, timeZone);
  const faultCode = current.workType === "FAULT_CALL" ? current.faultCode?.code : undefined;
  if (!faultCode) return { kind: "no-fault-code", window };

  const calls = candidates
    .filter(
      (w) =>
        w.id !== current.id &&
        w.atm.id === current.atm.id &&
        w.workType === "FAULT_CALL" &&
        w.faultCode?.code === faultCode &&
        isInEarlierWindow(w.registeredAt, window),
    )
    .sort(byRegisteredAtDesc);
  return { kind: "matches", window, faultCode, calls };
}

// ---------------------------------------------------------------------------
// Device page: period and filters

export type DevicePeriodOption = HistoryWindowDays | "all";

/** Parses the device period from a URL parameter ("7", "14", "30", "90" or "all"); default 30. */
export function parseDevicePeriod(value: SearchParam): DevicePeriodOption {
  return firstValue(value).toLowerCase() === "all" ? "all" : parseHistoryWindow(value);
}

/**
 * The device-level view. The reference time is the end of the fixed synthetic
 * reference date (25.10.2026 23:59:59.999, Estonian time). A numeric option is
 * the calendar days ending on, and including, that date; "all" is the full
 * history (no period).
 */
export type DevicePeriodView = {
  option: DevicePeriodOption;
  referenceDate: string;
  referenceTime: Date;
  /** Null for the full history. */
  period: AnalysisPeriod | null;
};

export function devicePeriodView(
  option: DevicePeriodOption = DEFAULT_HISTORY_WINDOW_DAYS,
  referenceDate: string = REFERENCE_DATE,
  timeZone: string = ANALYSIS_TIME_ZONE,
): DevicePeriodView {
  return {
    option,
    referenceDate,
    referenceTime: periodEndingOn(referenceDate, 1, timeZone).end,
    period: option === "all" ? null : periodEndingOn(referenceDate, option, timeZone),
  };
}

export type DeviceHistoryFilters = {
  /** Null for the full history. */
  period: AnalysisPeriod | null;
  /** Exact recorded fault code, or null for all fault codes. */
  faultCode: string | null;
  workType: WorkType | null;
};

/**
 * Combination rule: a fault code applies to fault calls only. Choosing
 * maintenance clears the fault code, so the two never contradict each other.
 */
export function normalizeDeviceFilters(filters: DeviceHistoryFilters): DeviceHistoryFilters {
  const faultCode = filters.faultCode?.trim() || null;
  return {
    period: filters.period,
    workType: filters.workType,
    faultCode: filters.workType === "MAINTENANCE" ? null : faultCode,
  };
}

export type DeviceHistoryResult<T> = {
  filters: DeviceHistoryFilters;
  /** Work orders to show, in the input order (newest first in the UI). */
  items: T[];
  /** Fault-call work orders among the items; technician visits and maintenance are never counted. */
  faultCallCount: number;
  /** True when a fault code is selected and maintenance orders in the period are hidden because of it. */
  maintenanceHiddenByCode: boolean;
};

/**
 * Applies the device period, fault-code and work-type filters. The list and
 * any chart must both use this result so that they stay consistent.
 */
export function filterDeviceHistory<T extends Omit<HistoryRecord, "atm">>(
  workOrders: readonly T[],
  rawFilters: DeviceHistoryFilters,
): DeviceHistoryResult<T> {
  const filters = normalizeDeviceFilters(rawFilters);
  const { period, faultCode, workType } = filters;
  const inPeriod = workOrders.filter(
    (w) => period === null || (w.registeredAt >= period.start && w.registeredAt <= period.end),
  );
  const items = inPeriod.filter((w) => {
    if (workType !== null && w.workType !== workType) return false;
    if (faultCode !== null) return w.workType === "FAULT_CALL" && w.faultCode?.code === faultCode;
    return true;
  });
  return {
    filters,
    items,
    faultCallCount: items.filter((w) => w.workType === "FAULT_CALL").length,
    maintenanceHiddenByCode:
      faultCode !== null && workType !== "FAULT_CALL" && inPeriod.some((w) => w.workType === "MAINTENANCE"),
  };
}

/** Distinct recorded fault codes of the fault calls, sorted, for the fault-code filter. */
export function faultCodeOptions(workOrders: readonly Omit<HistoryRecord, "atm" | "id" | "registeredAt">[]): CodeRef[] {
  const byCode = new Map<string, CodeRef>();
  for (const w of workOrders) {
    if (w.workType === "FAULT_CALL" && w.faultCode && !byCode.has(w.faultCode.code)) {
      byCode.set(w.faultCode.code, w.faultCode);
    }
  }
  return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
}
