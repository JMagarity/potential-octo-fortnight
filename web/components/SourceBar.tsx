import { formatPoints } from "@/lib/playSummary";

type Sources = { td: number; yards: number; receptions: number; other: number };

const r1 = (n: number) => Math.round(n * 10) / 10;

const SEGMENTS = [
  { key: "td", label: "TDs", cls: "bg-gold" },
  { key: "yards", label: "Yards", cls: "bg-mint" },
  { key: "receptions", label: "Catches", cls: "bg-chalk" },
  { key: "other", label: "Other", cls: "bg-clay" },
] as const;

/**
 * Where the points came from. The reported total is Sleeper's; any gap between
 * it and our play-level sum is folded into "Other" so the segments always add
 * up to the number shown.
 */
export function SourceBar({ bySource, total }: { bySource: Sources; total: number }) {
  const gap = total - (bySource.td + bySource.yards + bySource.receptions + bySource.other);
  const values: Record<(typeof SEGMENTS)[number]["key"], number> = { ...bySource, other: bySource.other + gap };
  const parts = SEGMENTS.map((s) => ({ ...s, value: r1(values[s.key]) })).filter((s) => s.value !== 0);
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
