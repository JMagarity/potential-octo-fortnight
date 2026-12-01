import { formatPoints, legendValues, type SourceKey } from "@/lib/playSummary";

const SEGMENTS: Record<SourceKey, { label: string; cls: string }> = {
  td: { label: "TDs", cls: "bg-gold" },
  yards: { label: "Yards", cls: "bg-mint" },
  receptions: { label: "Catches", cls: "bg-chalk" },
  other: { label: "Other", cls: "bg-clay" },
};

/**
 * Where the points came from. The reported total is Sleeper's; any gap between
 * it and our play-level sum is folded into "Other" so the legend always adds
 * up to the number shown.
 */
export function SourceBar({ bySource, total }: { bySource: Record<SourceKey, number>; total: number }) {
  const parts = legendValues(bySource, total).map((p) => ({ ...p, ...SEGMENTS[p.key] }));
  const positive = parts.filter((p) => p.value > 0);
  const sum = positive.reduce((a, p) => a + p.value, 0);

  return (
    <div data-testid="source-bar">
      <div className="yard-lines relative flex h-3 overflow-hidden rounded-sm bg-turf-3" aria-hidden="true">
        {positive.map((p) => (
          <div key={p.key} className={`grow-in ${p.cls}`} style={{ width: `${(p.value / sum) * 100}%` }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-chalk-dim">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`inline-block size-2 rounded-full ${p.cls}`} />
            {p.label} <span className="num text-chalk">{formatPoints(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
