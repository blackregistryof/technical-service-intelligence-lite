/**
 * Quiet text for a value that is absent in the source data. Use it instead of
 * placeholders so that missing information is never disguised, without
 * drawing more attention than the recorded values around it.
 */
export function MissingValue({ children = "Puudub" }: { children?: React.ReactNode }) {
  return <span className="text-sm italic text-slate-500">{children}</span>;
}
