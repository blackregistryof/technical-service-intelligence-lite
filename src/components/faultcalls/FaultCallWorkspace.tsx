import Link from "next/link";
import { EarlierHistorySection } from "@/components/faultcalls/EarlierHistorySection";
import { FaultCallDetail } from "@/components/faultcalls/FaultCallDetail";
import { FaultCallList } from "@/components/faultcalls/FaultCallList";
import { HandoverSection } from "@/components/faultcalls/HandoverSection";
import { StatusFilter } from "@/components/faultcalls/StatusFilter";
import { SearchForm } from "@/components/SearchForm";
import { EmptyState } from "@/components/ui/EmptyState";
import type { ActiveStatus, StatusCounts } from "@/lib/domain/filters";
import {
  DEFAULT_HISTORY_WINDOW_DAYS,
  type EarlierSameCodeHistory,
  type HistoryWindowDays,
} from "@/lib/domain/history";
import { selectionState } from "@/lib/domain/selection";
import type { FaultCallListItem, WorkOrder } from "@/lib/domain/types";
import { describeFaultCallResult } from "@/lib/format";
import { buildHandoverSummary } from "@/lib/handover";
import { illustrativeDraftFor } from "@/lib/study/illustrative-drafts";
import { faultCallDetailHref, faultCallListHref, withListParams } from "@/lib/links";
import { textLink } from "@/components/ui/styles";

const linkClass = textLink;

/**
 * Rikketeated master-detail workspace (server component).
 * - ≥1024 px: list | selected call
 * - <1024 px: list and detail are separate URLs (/rikketeated, /rikketeated/[id])
 * The page scrolls as a whole; there are no nested scroll areas. Search,
 * status filter and history window are kept in the URL.
 */
export function FaultCallWorkspace({
  items,
  counts,
  query,
  status,
  window = DEFAULT_HISTORY_WINDOW_DAYS,
  selected = null,
  earlierHistory = null,
}: {
  /** Active fault calls after search and status filter, newest first. */
  items: FaultCallListItem[];
  /** Counts of the search result before the status filter. */
  counts: StatusCounts;
  query: string;
  status: ActiveStatus | null;
  /** Earlier-history window (7/14/30/90 days). */
  window?: HistoryWindowDays;
  selected?: WorkOrder | null;
  /** Earlier same-code fault calls of the selected call (findEarlierSameCodeFaultCalls). */
  earlierHistory?: EarlierSameCodeHistory<WorkOrder> | null;
}) {
  const listParams = { query, status, window };
  const basePath = selected ? `/rikketeated/${encodeURIComponent(selected.id)}` : "/rikketeated";
  const selection = selectionState(selected, items);
  const hasSelection = selected !== null;

  return (
    <div className="space-y-4">
      <header className={`space-y-1 ${hasSelection ? "hidden lg:block" : ""}`}>
        {hasSelection ? (
          <p className="text-2xl font-semibold text-slate-900">Rikketeated</p>
        ) : (
          <h1 id="rikketeated-pealkiri" className="text-2xl font-semibold text-slate-900">
            Rikketeated
          </h1>
        )}
        <p className="text-sm text-slate-600">
          Avatud ja ootel rikketeated, uusimad eespool. Suletud rikketeated ja hooldustööd on
          nähtavad seadme ajaloos.
        </p>
      </header>

      {hasSelection ? (
        <nav aria-label="Asukoht" className="text-sm lg:hidden">
          <Link href={faultCallListHref(listParams)} className={linkClass}>
            ← Rikketeated
          </Link>
        </nav>
      ) : null}

      <div className="gap-4 lg:grid lg:grid-cols-[minmax(18rem,21rem)_minmax(0,1fr)] lg:items-start">
        <section
          aria-labelledby="nimekiri-pealkiri"
          className={`min-w-0 space-y-3 ${hasSelection ? "hidden lg:block" : ""}`}
        >
          <h2 id="nimekiri-pealkiri" className="sr-only">
            Aktiivsed rikketeated
          </h2>
          <SearchForm
            action={basePath}
            label="Otsi töökäsu või automaadi numbri järgi"
            placeholder="WO-27480 või ATM-0101"
            defaultValue={query}
            hiddenFields={{
              ...(status ? { staatus: status } : {}),
              ...(window !== DEFAULT_HISTORY_WINDOW_DAYS ? { aken: String(window) } : {}),
            }}
            clearHref={withListParams(basePath, { status, window })}
          />
          <StatusFilter counts={counts} selected={status} query={query} window={window} basePath={basePath} />
          <p className="text-sm text-slate-700" aria-live="polite">
            {describeFaultCallResult(items.length, status, query)}
          </p>

          {selected && selection === "filteredOut" ? (
            <p role="note" className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              Valitud rikketeade {selected.externalId} ei vasta praegusele otsingule või filtrile.{" "}
              <Link href={faultCallDetailHref(selected.id, { window })} className={linkClass}>
                Näita kõiki aktiivseid
              </Link>
            </p>
          ) : null}
          {selected && selection === "notActive" ? (
            <p role="note" className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              Valitud rikketeade {selected.externalId} on suletud ega kuulu aktiivsesse nimekirja.
            </p>
          ) : null}

          {items.length === 0 ? (
            <EmptyState
              title={
                query || status
                  ? "Valikule vastavaid rikketeateid ei leitud."
                  : "Avatud või ootel rikketeateid ei ole."
              }
            >
              {query || status ? (
                <Link href={withListParams(basePath, { window })} className={linkClass}>
                  Tühjenda otsing ja filter
                </Link>
              ) : null}
            </EmptyState>
          ) : (
            <FaultCallList items={items} selectedId={selected?.id ?? null} listParams={listParams} />
          )}
        </section>

        <div className={`min-w-0 ${hasSelection ? "" : "hidden lg:block"}`}>
          {selected ? (
            <FaultCallDetail
              workOrder={selected}
              isActive={selection !== "notActive"}
              history={
                earlierHistory ? (
                  <EarlierHistorySection
                    history={earlierHistory}
                    faultCode={selected.faultCode}
                    atmNumber={selected.atm.atmNumber}
                    hrefForWindow={(days) => faultCallDetailHref(selected.id, { ...listParams, window: days })}
                    hrefForCall={(id) => faultCallDetailHref(id, listParams)}
                  />
                ) : null
              }
              handover={
                earlierHistory ? (
                  <HandoverSection
                    summary={buildHandoverSummary(selected, earlierHistory)}
                    windowDays={earlierHistory.window.days}
                    draft={illustrativeDraftFor(selected.id)}
                  />
                ) : null
              }
            />
          ) : (
            <EmptyState title="Vali rikketeade nimekirjast">
              <p>
                Valitud rikketeate algne kirjeldus, tehnikukülastused ja varasemad sama koodiga
                rikketeated kuvatakse siin.
              </p>
              <p className="mt-1">
                Nimekiri on järjestatud registreerimisaja järgi, uusimad eespool; järjekord ei
                tähista prioriteeti.
              </p>
            </EmptyState>
          )}
        </div>
      </div>
    </div>
  );
}
