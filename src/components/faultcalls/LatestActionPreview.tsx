import { MissingValue } from "@/components/ui/MissingValue";
import type { LatestRecordedVisit } from "@/lib/domain/types";
import { formatDateTime, isoDateTime } from "@/lib/format";

/**
 * The latest recorded technician action in the fault-call list, with the
 * same visit's recorded outcome when there is one. The outcome is shown
 * verbatim as the latest visit's result; it is not presented as the reason a
 * call is currently on hold. A missing outcome adds no text, to keep the row
 * compact. Long text is shortened here; the detail view shows the full visit.
 */
export function LatestActionPreview({ latestVisit }: { latestVisit: LatestRecordedVisit | null }) {
  if (latestVisit === null) {
    return <MissingValue>Tehnikukülastusi pole registreeritud</MissingValue>;
  }

  return (
    <div className="space-y-0.5">
      <p className="line-clamp-2 break-words text-sm text-slate-900">
        <span className="font-medium">Viimane tegevus:</span> {latestVisit.actions}
      </p>
      <p className="text-meta text-slate-700">
        <time dateTime={isoDateTime(latestVisit.visitedAt)} className="whitespace-nowrap text-slate-600">
          {formatDateTime(latestVisit.visitedAt)}
        </time>
        {latestVisit.outcome ? <> · Viimase külastuse tulemus: {latestVisit.outcome}</> : null}
      </p>
    </div>
  );
}
