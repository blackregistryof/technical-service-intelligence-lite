import Link from "next/link";
import { StatusBadge } from "@/components/Badges";
import { CodeChip } from "@/components/ui/CodeChip";
import { MissingValue } from "@/components/ui/MissingValue";
import { recordLink, textLink } from "@/components/ui/styles";
import { mostRecentVisit } from "@/lib/domain/analysis";
import { HISTORY_WINDOW_DAYS, type EarlierSameCodeHistory, type HistoryWindowDays } from "@/lib/domain/history";
import type { CodeRef, WorkOrder } from "@/lib/domain/types";
import { countFaultCalls, countVisits, formatDateTime, isoDateTime } from "@/lib/format";

/** Window choice as plain links (works without JavaScript), like the status filter. */
function WindowSelector({
  selected,
  hrefFor,
}: {
  selected: HistoryWindowDays;
  hrefFor: (days: HistoryWindowDays) => string;
}) {
  return (
    <nav aria-label="Ajaaken">
      <ul className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
        {HISTORY_WINDOW_DAYS.map((days) => {
          const isSelected = days === selected;
          return (
            <li key={days}>
              <Link
                href={hrefFor(days)}
                aria-current={isSelected ? "page" : undefined}
                className={`inline-flex whitespace-nowrap rounded-md px-2 py-1.5 text-sm font-medium sm:px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  isSelected
                    ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-300"
                    : "text-slate-700 hover:bg-white/70 hover:text-slate-900"
                }`}
              >
                {days} päeva
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** One earlier matching call with its latest recorded visit; the full record opens in the workspace. */
function MatchItem({ call, href }: { call: WorkOrder; href: string }) {
  const latest = mostRecentVisit(call.visits);
  return (
    <li className="rounded-md border border-slate-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link href={href} className={`font-semibold ${recordLink}`}>
          {call.externalId}
        </Link>
        <StatusBadge status={call.status} showIcon />
        <time dateTime={isoDateTime(call.registeredAt)} className="ml-auto text-meta text-slate-600">
          <span className="sr-only">Registreeritud </span>
          {formatDateTime(call.registeredAt)}
        </time>
      </div>
      <p className="mt-1 line-clamp-2 break-words text-slate-900">{call.originalDescription}</p>
      {latest === null ? (
        <p className="mt-1">
          <MissingValue>Tehnikukülastusi pole registreeritud</MissingValue>
        </p>
      ) : (
        <dl className="mt-2 grid gap-x-3 gap-y-0.5 border-l-2 border-slate-200 pl-3 sm:grid-cols-[9rem_1fr]">
          <dt className="text-slate-600">Viimane külastus</dt>
          <dd className="text-slate-900">
            <time dateTime={isoDateTime(latest.visitedAt)}>{formatDateTime(latest.visitedAt)}</time>{" "}
            <span className="text-slate-600">({countVisits(call.visits.length)})</span>
          </dd>
          <dt className="text-slate-600">Tehtud tööd</dt>
          <dd className="text-slate-900">{latest.actions}</dd>
          <dt className="text-slate-600">Tulemus</dt>
          <dd className="text-slate-900">
            {latest.outcome ?? <MissingValue>Külastuse tulemust ei ole registreeritud</MissingValue>}
          </dd>
          <dt className="text-slate-600">Lahenduskood</dt>
          <dd>
            <CodeChip code={latest.resolution} missingLabel="Puudub" />
          </dd>
        </dl>
      )}
    </li>
  );
}

/**
 * Earlier fault calls on the same ATM with the same recorded fault code,
 * within the selected window before the selected call (computed by
 * findEarlierSameCodeFaultCalls). An empty result is stated as such and is
 * never presented as evidence of reliability.
 */
export function EarlierHistorySection({
  history,
  faultCode,
  atmNumber,
  hrefForWindow,
  hrefForCall,
}: {
  history: EarlierSameCodeHistory<WorkOrder>;
  /** The selected call's fault code with its description (null if none). */
  faultCode: CodeRef | null;
  atmNumber: string;
  hrefForWindow: (days: HistoryWindowDays) => string;
  hrefForCall: (id: string) => string;
}) {
  const { window } = history;
  return (
    <section
      aria-labelledby="varasem-pealkiri"
      className="space-y-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id="varasem-pealkiri" className="text-base font-semibold text-slate-900">
          Varasemad sama rikkekoodiga rikketeated
        </h2>
        <WindowSelector selected={window.days} hrefFor={hrefForWindow} />
      </div>

      <dl className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
        <dt className="text-slate-600">Rikkekood</dt>
        <dd>
          <CodeChip code={faultCode} />
        </dd>
        <dt className="text-slate-600">Võrdlusaeg</dt>
        <dd className="text-slate-900">
          <time dateTime={isoDateTime(window.referenceTime)} className="font-medium">
            {formatDateTime(window.referenceTime)}
          </time>
        </dd>
        <dt className="text-slate-600">Ajaaken</dt>
        <dd className="text-slate-900">
          {window.days} päeva, alates <time dateTime={isoDateTime(window.start)}>{formatDateTime(window.start)}</time>
        </dd>
      </dl>

      {history.kind === "no-fault-code" ? (
        <p className="text-sm text-slate-700">
          Valitud rikketeatel ei ole rikkekoodi, seega sama koodiga varasemaid rikketeateid ei otsita.
        </p>
      ) : history.calls.length === 0 ? (
        <div className="space-y-1 text-sm text-slate-700">
          <p className="font-medium text-slate-900">
            Valitud {window.days} päeva aknas ei ole automaadil {atmNumber} varasemaid rikketeateid koodiga{" "}
            {history.faultCode}.
          </p>
          <p>
            See ei tähenda, et seade oleks töökindel või et rike ei võiks korduda.{" "}
            <Link href={`/seadmed/${atmNumber}`} className={textLink}>
              Vaata automaadi {atmNumber} kogu ajalugu
            </Link>
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-900" aria-live="polite">
            Leitud {countFaultCalls(history.calls.length)}.
          </p>
          <ol className="space-y-2">
            {history.calls.map((call) => (
              <MatchItem key={call.id} call={call} href={hrefForCall(call.id)} />
            ))}
          </ol>
        </div>
      )}

      <p className="text-meta text-slate-600">Sama rikkekood ei tõenda ühist tehnilist põhjust.</p>

      <details className="text-meta text-slate-700">
        <summary className="cursor-pointer rounded-sm font-medium text-blue-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
          Kuidas arvestatakse?
        </summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>Võrdlusaeg on valitud rikketeate registreerimisaeg (Eesti aeg).</li>
          <li>
            Ajaaken algab samal kellaajal {window.days} kalendripäeva varem. Valitud rikketeade ja hilisemad kirjed ei
            kuulu siia.
          </li>
          <li>
            Arvestatakse sama automaadi rikketeateid, millel on sama registreeritud rikkekood. Loendatakse töökäske,
            mitte tehnikukülastusi; hooldustööd ei kuulu siia.
          </li>
          <li>Sama kood tähendab, et registreeriti sama kood, mitte et tehniline põhjus oleks tõendatult sama.</li>
          <li>Tühi tulemus ei tõenda töökindlust: varasemad kirjed võivad olla väljaspool valitud akent.</li>
        </ul>
      </details>
    </section>
  );
}
