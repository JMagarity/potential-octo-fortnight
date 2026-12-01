import Link from "next/link";
import type { PlayerReview } from "@/lib/review";
import { SourceBar } from "./SourceBar";
import { formatTotal } from "@/lib/playSummary";

export const PROCESSING_NOTE = "Breakdown still processing for this game";
export const NO_BREAKDOWN_NOTE = "Breakdown not available yet";

const VERDICT_CLS: Record<string, string> = {
  "TD-dependent": "border-gold text-gold",
  "Big-play driven": "border-mint text-mint",
  "Volume, no luck": "border-clay text-clay",
  Efficient: "border-chalk text-chalk",
  "Quiet day": "border-chalk-dim text-chalk-dim",
};

export function VerdictChip({ verdict }: { verdict: string }) {
  return (
    <span
      data-testid="verdict"
      className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${VERDICT_CLS[verdict] ?? "border-chalk-dim text-chalk-dim"}`}
    >
      {verdict}
    </span>
  );
}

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
            {player.verdict && (
              <div className="mt-1.5">
                <VerdictChip verdict={player.verdict} />
              </div>
            )}
          </div>
          <p className="num font-display text-4xl font-extrabold leading-none">{formatTotal(player.total)}</p>
        </div>
        <div className="mt-3 pl-12">
          {player.status === "ok" && player.breakdown ? (
            <SourceBar bySource={player.breakdown.bySource} total={player.total} />
          ) : (
            <BreakdownNote status={player.status} />
          )}
        </div>
      </Link>
    </li>
  );
}
