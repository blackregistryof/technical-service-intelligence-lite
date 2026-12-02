import Link from "next/link";
import { StatusBadge, WorkTypeBadge } from "@/components/Badges";
import { CodeChip } from "@/components/ui/CodeChip";
import { CompletenessChips } from "@/components/ui/CompletenessChips";
import { MaintenanceIcon } from "@/components/ui/icons";
import { MissingValue } from "@/components/ui/MissingValue";
import { textLink } from "@/components/ui/styles";
import { VisitItem } from "@/components/ui/VisitItem";
import { latestRecordedVisit } from "@/lib/domain/analysis";
import { describeCompleteness } from "@/lib/domain/completeness";
import type { WorkOrder } from "@/lib/domain/types";
import { formatDateTime, isoDateTime } from "@/lib/format";

/**
 * Fault-call detail in the V0.2 order: the current fault (device, status,
 * original description), the recorded technician actions (latest visit
 * visible, earlier visits expandable) and the relevant earlier history
 * (passed in as `history`). Presentation only; all values come from the
 * repository and are shown verbatim.
 */
export function FaultCallDetail({
  workOrder,
  isActive,
  history = null,
}: {
  workOrder: WorkOrder;
  /** False for closed calls opened from device history. */
  isActive: boolean;
  /** The earlier same-code history section. */
  history?: React.ReactNode;
}) {
  const visits = workOrder.visits; // chronological, oldest first
  const latest = visits.at(-1) ?? null;
  const latestRecorded = latestRecordedVisit(visits);
  const earlier = visits.slice(0, -1);
  const deviceHref = `/seadmed/${workOrder.atm.atmNumber}`;

  return (
    <article aria-labelledby="rikketeade-pealkiri" className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="rikketeade-pealkiri" className="text-2xl font-semibold text-slate-900">
              Rikketeade {workOrder.externalId}
            </h1>
            <WorkTypeBadge workType={workOrder.workType} showIcon />
          </div>
          <p className="text-sm text-slate-700">
            Registreeritud{" "}
            <time dateTime={isoDateTime(workOrder.registeredAt)} className="font-medium">
              {formatDateTime(workOrder.registeredAt)}
            </time>
          </p>
        </div>
        <Link
          href={deviceHref}
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <MaintenanceIcon className="h-4 w-4" />
          {workOrder.atm.atmNumber} teenindusajalugu
        </Link>
      </header>

      {!isActive ? (
        <p role="note" className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          See rikketeade on suletud ega kuulu aktiivsete rikketeadete nimekirja.
        </p>
      ) : null}

      <section aria-labelledby="praegune-pealkiri" className="space-y-3">
        <h2 id="praegune-pealkiri" className="text-sm font-semibold text-slate-700">
          Praegune rike
        </h2>
        <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[12rem_1fr]">
          <dt className="text-slate-600">Automaat</dt>
          <dd className="text-slate-900">
            <Link href={deviceHref} className={`font-semibold ${textLink}`}>
              {workOrder.atm.atmNumber}
            </Link>{" "}
            {workOrder.atm.model}
          </dd>
          <dt className="text-slate-600">Staatus</dt>
          <dd>
            <StatusBadge status={workOrder.status} showIcon />
          </dd>
          {latestRecorded ? (
            <>
              <dt className="text-slate-600">Viimase külastuse tulemus</dt>
              <dd className="text-slate-900">
                {latestRecorded.outcome ?? <MissingValue>Külastuse tulemust ei ole registreeritud</MissingValue>}
              </dd>
            </>
          ) : null}
          <dt className="text-slate-600">Rikkekood</dt>
          <dd>
            <CodeChip code={workOrder.faultCode} />
          </dd>
        </dl>
        <div className="space-y-1">
          <h3 className="text-meta font-medium text-slate-600">Algne kirjeldus</h3>
          <p className="whitespace-pre-line break-words text-base text-slate-900">
            {workOrder.originalDescription}
          </p>
        </div>
      </section>

      <section
        aria-labelledby="kylastused-pealkiri"
        className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
      >
        <h2 id="kylastused-pealkiri" className="text-base font-semibold text-slate-900">
          Tehnikukülastused ({visits.length})
        </h2>
        {latest === null ? (
          <MissingValue>Tehnikukülastusi ei ole registreeritud.</MissingValue>
        ) : (
          <>
            <VisitItem visit={latest} position={visits.length} total={visits.length} isLatest={visits.length > 1} />
            {earlier.length > 0 ? (
              <details className="group rounded-md border border-slate-200">
                <summary className="cursor-pointer rounded-md px-3 py-2 text-sm font-medium text-blue-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
                  Varasemad külastused ({earlier.length})
                </summary>
                <ol className="space-y-2 p-2 pt-0">
                  {earlier.map((visit, index) => (
                    <li key={visit.id}>
                      <VisitItem visit={visit} position={index + 1} total={visits.length} />
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
          </>
        )}
      </section>

      {history}

      <section aria-labelledby="info-pealkiri" className="space-y-2">
        <h2 id="info-pealkiri" className="text-sm font-semibold text-slate-700">
          Registreeritud ja puuduv info
        </h2>
        <CompletenessChips items={describeCompleteness(workOrder)} />
      </section>

      <p className="text-sm text-slate-700">
        Lähtekirje <span className="font-mono">{workOrder.externalId}</span> · allikas{" "}
        <span className="font-mono">{workOrder.sourceSystem}</span> ·{" "}
        <Link href={`${deviceHref}#${workOrder.id}`} className={textLink}>
          Vaata seda rikketeadet automaadi {workOrder.atm.atmNumber} tööde ajaloos
        </Link>
      </p>
    </article>
  );
}
