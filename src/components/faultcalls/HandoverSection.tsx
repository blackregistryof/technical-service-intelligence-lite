import { CopyableText } from "@/components/faultcalls/CopyableText";
import { HANDOVER_TITLE } from "@/lib/handover";
import {
  ILLUSTRATIVE_DRAFT_ORIGIN,
  ILLUSTRATIVE_DRAFT_TITLE,
  illustrativeDraftText,
  type IllustrativeDraft,
} from "@/lib/study/illustrative-drafts";

/**
 * Collapsible handover block: the factual summary (recorded data only) and,
 * for the two study scenarios only, a separately labelled prewritten
 * illustrative instruction draft. Each block is copied on its own, so the
 * draft is never mixed into the factual summary.
 */
export function HandoverSection({
  summary,
  windowDays,
  draft,
}: {
  /** Text from buildHandoverSummary. */
  summary: string;
  windowDays: number;
  /** Prewritten study draft, or null for every other record. */
  draft: IllustrativeDraft | null;
}) {
  return (
    <details className="group rounded-lg border border-slate-200 bg-white shadow-sm">
      <summary className="cursor-pointer rounded-lg px-3 py-2.5 text-base font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
        {HANDOVER_TITLE}
      </summary>
      <div className="space-y-4 border-t border-slate-200 p-3">
        <section aria-labelledby="kokkuvote-pealkiri" className="space-y-2">
          <h2 id="kokkuvote-pealkiri" className="text-sm font-semibold text-slate-800">
            Registreeritud andmed
          </h2>
          <p className="text-sm text-slate-700">
            Rikketeade, viimane tehnikukülastus ja sama koodiga varasemad rikketeated valitud {windowDays} päeva aknas.
          </p>
          <CopyableText text={summary} label={HANDOVER_TITLE} buttonLabel="Kopeeri kokkuvõte" />
        </section>

        {draft ? (
          <section
            aria-labelledby="mustand-pealkiri"
            className="space-y-2 rounded-md border border-dashed border-slate-400 bg-slate-50 p-3"
          >
            <h2 id="mustand-pealkiri" className="text-sm font-semibold text-slate-800">
              {ILLUSTRATIVE_DRAFT_TITLE} (uuringu stsenaarium {draft.scenario})
            </h2>
            <p className="text-sm text-slate-700">{ILLUSTRATIVE_DRAFT_ORIGIN}</p>
            <CopyableText
              text={illustrativeDraftText(draft)}
              label={`${ILLUSTRATIVE_DRAFT_TITLE}, uuringu stsenaarium ${draft.scenario}`}
              buttonLabel="Kopeeri mustand"
            />
          </section>
        ) : null}
      </div>
    </details>
  );
}
