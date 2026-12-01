import type { PlayerReview } from "@/lib/review";
import { formatPlayRow, formatPoints, scoringPlays } from "@/lib/playSummary";

type Breakdown = NonNullable<PlayerReview["breakdown"]>;

const isTd = (stats: Record<string, number>) => Object.entries(stats).some(([k, v]) => k.endsWith("_td") && v > 0);

export function PlayList({ breakdown }: { breakdown: Breakdown }) {
  const adj = Math.round(breakdown.adjustment * 10) / 10;
  return (
    <ol className="border-t border-chalk/15">
      {scoringPlays(breakdown.plays).map((p) => (
        <li
          key={`${p.gameId}-${p.playId}`}
          className={`flex items-baseline justify-between gap-3 border-b border-chalk/15 py-3 pl-3 ${isTd(p.stats) ? "border-l-4 border-l-gold" : "border-l-4 border-l-transparent"}`}
        >
          <p className="num min-w-0 text-[0.95rem] leading-snug">{formatPlayRow(p)}</p>
          <p className="num shrink-0 text-xs text-chalk-dim">
            {p.epa == null ? "EPA —" : `EPA ${p.epa > 0 ? "+" : p.epa < 0 ? "−" : ""}${Math.abs(p.epa).toFixed(1)}`}
          </p>
        </li>
      ))}
      {adj !== 0 && (
        <li data-testid="adjustment-row" className="flex items-baseline justify-between gap-3 border-b border-chalk/15 border-l-4 border-l-clay py-3 pl-3">
          <p className="text-[0.95rem]">Other / adjustments</p>
          <p className="num font-semibold">{formatPoints(adj)}</p>
        </li>
      )}
      <li className="flex items-baseline justify-between py-3 pl-4 font-semibold">
        <span>Sleeper total</span>
        <span className="num font-display text-3xl font-extrabold">{breakdown.total.toFixed(1)}</span>
      </li>
    </ol>
  );
}
