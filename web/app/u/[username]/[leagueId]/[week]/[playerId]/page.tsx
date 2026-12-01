import Link from "next/link";
import { buildTeamReview, SleeperUnavailableError } from "@/lib/data";
import { BreakdownNote } from "@/components/PlayerRow";
import { SourceBar } from "@/components/SourceBar";
import { PlayList } from "@/components/PlayList";
import { parseWeek, safeDecode } from "@/lib/params";
import { formatEpa, formatPlayInputs, formatRate, formatTotal, scoringPlays } from "@/lib/playSummary";
import { EmptyState, LeagueNotFound, NoMatchup, SleeperDown, UserNotFound } from "@/components/EmptyState";

export default async function PlayerPage({
  params,
}: {
  params: Promise<{ username: string; leagueId: string; week: string; playerId: string }>;
}) {
  const p = await params;
  const username = safeDecode(p.username);
  const week = parseWeek(p.week);
  const back = `/u/${encodeURIComponent(username)}/${p.leagueId}/${p.week}`;

  let result;
  try {
    result = await buildTeamReview(username, p.leagueId, week);
  } catch (err) {
    if (err instanceof SleeperUnavailableError) return <SleeperDown />;
    throw err;
  }
  if (result.kind === "sleeper_down") return <SleeperDown />;
  if (result.kind === "user_not_found") return <UserNotFound />;
  if (result.kind === "league_not_found") return <LeagueNotFound href={`/u/${encodeURIComponent(username)}`} />;
  if (result.kind === "no_matchup") return <NoMatchup href={`/u/${encodeURIComponent(username)}`} week={week} />;

  const player = result.team.find((x) => x.sleeperId === safeDecode(p.playerId));
  if (!player) return <EmptyState title="That player isn't on this roster" href={back} action={`Back to Week ${week}`} />;

  const a = player.advanced;
  const bd = player.breakdown;
  // The rate divides play-level points (not Sleeper's total), so show its inputs next to it.
  const rateNotes: string[] = [];
  if (bd) {
    rateNotes.push(formatPlayInputs(bd.playSum, a.opportunities));
    if (bd.adjustment !== 0) rateNotes.push("Excludes bonuses and adjustments");
  }
  const stats: { label: string; value: string; notes?: string[] }[] = [
    { label: "Fantasy points", value: formatTotal(player.total) },
    { label: "Value created (EPA)", value: formatEpa(a.epaTotal) ?? "—" },
    { label: "Play points / opp", value: formatRate(a.pointsPerOpp), notes: rateNotes },
    { label: `${player.position} avg`, value: formatRate(a.positionPointsPerOpp) },
    { label: "Snap share", value: a.snapPct == null ? "—" : `${Math.round(a.snapPct)}%` },
    { label: "Touches", value: String(a.touches) },
    { label: "Red-zone touches", value: String(a.redZoneTouches) },
    { label: "Opportunities", value: String(a.opportunities) },
  ];

  return (
    <main className="pt-2">
      <Link href={back} className="inline-block py-2 text-chalk-dim">
        Week {week}
      </Link>
      <div className="mt-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-5xl font-black leading-none">{player.name}</h1>
          <p className="mt-2 text-chalk-dim">{player.position} · {player.isStarter ? "Started" : "Bench"}</p>
        </div>
        <p className="num font-display text-7xl font-black leading-none">{formatTotal(player.total)}</p>
      </div>

      {player.status === "ok" && player.breakdown ? (
        <>
          <div className="mt-6">
            <SourceBar bySource={player.breakdown.bySource} total={player.total} />
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md bg-chalk/15">
            {stats.map((s) => (
              <div key={s.label} className="bg-turf px-3 py-3">
                <dt className="text-sm text-chalk-dim">{s.label}</dt>
                <dd className="num font-display text-3xl font-extrabold">{s.value}</dd>
                {s.notes?.map((n) => (
                  <p key={n} data-testid="tile-note" className="num mt-0.5 text-xs text-chalk-dim">{n}</p>
                ))}
              </div>
            ))}
          </dl>
          <h2 className="mb-2 mt-8 font-display text-2xl font-extrabold">Scoring plays</h2>
          {scoringPlays(player.breakdown.plays).length === 0 ? (
            <p className="text-chalk-dim">No scoring plays this week.</p>
          ) : null}
          <PlayList breakdown={player.breakdown} />
        </>
      ) : (
        <div className="mt-8">
          <BreakdownNote status={player.status} />
        </div>
      )}
    </main>
  );
}
