// Plain-text handover summary of a selected fault call, for copying to a
// technician. Built only from recorded fields: source IDs are kept, text is
// verbatim, and missing values are stated as missing, never filled in.

import { mostRecentVisit } from "@/lib/domain/analysis";
import type { EarlierSameCodeHistory } from "@/lib/domain/history";
import type { CodeRef, WorkOrder } from "@/lib/domain/types";
import { formatDateTime, STATUS_LABELS } from "@/lib/format";

export const HANDOVER_TITLE = "Tehnikule edastatav kokkuvõte";

const code = (ref: CodeRef | null, missing: string) =>
  ref === null ? missing : ref.description ? `${ref.code} – ${ref.description}` : ref.code;

function latestVisitLines(workOrder: WorkOrder): string[] {
  const latest = mostRecentVisit(workOrder.visits);
  if (latest === null) return ["Tehnikukülastusi ei ole registreeritud."];
  const position = workOrder.visits.indexOf(latest) + 1;
  return [
    `Viimane tehnikukülastus (${position}/${workOrder.visits.length}): ${formatDateTime(latest.visitedAt)}`,
    `- Tehtud tööd: ${latest.actions}`,
    `- Tehniku kommentaar: ${latest.originalComment?.trim() ? latest.originalComment : "Kommentaar puudub"}`,
    `- Viimase külastuse tulemus: ${latest.outcome?.trim() ? latest.outcome : "Külastuse tulemust ei ole registreeritud"}`,
    `- Lahenduskood: ${code(latest.resolution, "Lahenduskood puudub")}`,
  ];
}

function earlierCallLine(call: WorkOrder): string {
  const latest = mostRecentVisit(call.visits);
  const visit =
    latest === null
      ? "tehnikukülastusi ei ole registreeritud"
      : [
          `viimane külastus ${formatDateTime(latest.visitedAt)}: ${latest.actions}`,
          `tulemus: ${latest.outcome?.trim() ? latest.outcome : "ei ole registreeritud"}`,
          `lahenduskood: ${code(latest.resolution, "puudub")}`,
        ].join("; ");
  return `- ${call.externalId} (${call.id}), ${STATUS_LABELS[call.status]}, registreeritud ${formatDateTime(call.registeredAt)}; ${visit}`;
}

function earlierHistoryLines(history: EarlierSameCodeHistory<WorkOrder>): string[] {
  const { window } = history;
  const heading =
    `Varasemad sama koodiga rikketeated (${window.days} päeva enne võrdlusaega ` +
    `${formatDateTime(window.referenceTime)}; aken alates ${formatDateTime(window.start)}):`;
  if (history.kind === "no-fault-code") {
    return [heading, "Rikkekood puudub, seega sama koodiga varasemaid rikketeateid ei otsitud."];
  }
  if (history.calls.length === 0) {
    return [
      heading,
      `Valitud aknas ei ole sama koodiga (${history.faultCode}) varasemaid rikketeateid. ` +
        "See ei tähenda, et seade oleks töökindel või et rike ei võiks korduda.",
    ];
  }
  return [heading, ...history.calls.map(earlierCallLine)];
}

/**
 * The factual handover summary: the selected work order and ATM, the original
 * description, the latest recorded visit and the earlier same-code calls in
 * the selected window, with that window and its reference time.
 */
export function buildHandoverSummary(
  workOrder: WorkOrder,
  history: EarlierSameCodeHistory<WorkOrder>,
): string {
  return [
    `${HANDOVER_TITLE.toUpperCase()} (registreeritud andmed)`,
    `Rikketeade: ${workOrder.externalId} (allikas ${workOrder.sourceSystem}, ID ${workOrder.id})`,
    `Automaat: ${workOrder.atm.atmNumber}, ${workOrder.atm.model}`,
    `Staatus: ${STATUS_LABELS[workOrder.status]}`,
    `Registreeritud: ${formatDateTime(workOrder.registeredAt)} (Eesti aeg)`,
    `Rikkekood: ${code(workOrder.faultCode, "Rikkekood puudub")}`,
    `Algne kirjeldus: ${workOrder.originalDescription}`,
    "",
    ...latestVisitLines(workOrder),
    "",
    ...earlierHistoryLines(history),
    "",
    "Märkus: sama rikkekood tähendab sama registreeritud koodi, mitte tõendatud ühist tehnilist põhjust. " +
      "Andmed on sünteetilised (õppeotstarbeline prototüüp).",
  ].join("\n");
}
