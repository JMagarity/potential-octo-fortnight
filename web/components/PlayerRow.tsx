import Link from "next/link";
import type { PlayerReview } from "@/lib/review";
import { SourceBar } from "./SourceBar";
import { formatEfficiency, formatTotal } from "@/lib/playSummary";

export const PROCESSING_NOTE = "Breakdown still processing for this game";
export const NO_BREAKDOWN_NOTE = "Breakdown not available yet";

export function BreakdownNote({ status }: { status: PlayerReview["status"] }) {
  if (status === "processing") return <p className="text-sm text-chalk-dim">{PROCESSING_NOTE}</p>;
  if (status === "no_breakdown") return <p className="text-sm text-chalk-dim">{NO_BREAKDOWN_NOTE}</p>;
  return null;
}

export function PlayerRow({ player, href }: { player: PlayerReview; href: string }) {
  return (
    <li>
      <Link
        href={href}
        data-testid="player-row"
        className="block border-b border-chalk/15 py-4 active:bg-turf-2"
      >
        <div className="flex items-start gap-3">
          <span className="mt-1 w-9 shrink-0 rounded-sm bg-turf-3 py-0.5 text-center text-xs font-bold text-chalk-dim">
            {player.position || "—"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-semibold leading-tight">{player.name}</p>
          </div>
          <p className="num font-display text-4xl font-extrabold leading-none">{formatTotal(player.total)}</p>
        </div>
        <div className="mt-3 pl-12">
          {player.status === "ok" && player.breakdown ? (
            <>
              <SourceBar bySource={player.breakdown.bySource} total={player.total} />
              <p data-testid="efficiency" className="num mt-2 text-xs text-chalk-dim">
                {formatEfficiency(player.advanced, player.position)}
              </p>
            </>
          ) : (
            <BreakdownNote status={player.status} />
          )}
        </div>
      </Link>
    </li>
  );
}
