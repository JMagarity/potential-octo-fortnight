import { buildTeamReview, getCurrentWeek, SleeperUnavailableError } from "@/lib/data";
import { PlayerRow } from "@/components/PlayerRow";
import { LeagueNotFound, NoMatchup, SleeperDown, UserNotFound } from "@/components/EmptyState";
import { parseWeek, safeDecode } from "@/lib/params";
import { WeekPicker } from "@/components/WeekPicker";
import { formatTotal } from "@/lib/playSummary";

export default async function TeamPage({ params }: { params: Promise<{ username: string; leagueId: string; week: string }> }) {
  const p = await params;
  const username = safeDecode(p.username);
  const week = parseWeek(p.week);

  let result, current;
  try {
    [result, current] = await Promise.all([buildTeamReview(username, p.leagueId, week), getCurrentWeek()]);
  } catch (err) {
    if (err instanceof SleeperUnavailableError) return <SleeperDown />;
    throw err;
  }
  if (result.kind === "sleeper_down") return <SleeperDown />;
  if (result.kind === "user_not_found") return <UserNotFound />;
  if (result.kind === "league_not_found") return <LeagueNotFound href={`/u/${encodeURIComponent(username)}`} />;

  const base = `/u/${encodeURIComponent(username)}/${p.leagueId}`;
  if (result.kind === "no_matchup") {
    return (
      <main className="pt-4">
        <div className="flex items-end justify-between gap-3">
          <h1 className="font-display text-6xl font-black leading-none">Week {week}</h1>
          <WeekPicker base={base} current={Math.max(current.week, week)} selected={week} />
        </div>
        <NoMatchup href={`/u/${encodeURIComponent(username)}`} week={week} />
      </main>
    );
  }
  const starters = result.team.filter((x) => x.isStarter);
  const bench = result.team.filter((x) => !x.isStarter);
  const total = result.teamPoints; // Sleeper's official team score for that week

  return (
    <main className="pt-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-6xl font-black leading-none">Week {week}</h1>
          <p className="mt-1 text-chalk-dim">
            <span className="num font-semibold text-chalk">{formatTotal(total)}</span> from starters
          </p>
        </div>
        <WeekPicker base={base} current={Math.max(current.week, week)} selected={week} />
      </div>

      <h2 className="mt-8 font-display text-2xl font-extrabold">Starters</h2>
      <ul className="mt-1 border-t border-chalk/15">
        {starters.map((x) => (
          <PlayerRow key={x.sleeperId} player={x} href={`${base}/${week}/${x.sleeperId}`} />
        ))}
      </ul>

      {bench.length > 0 && (
        <>
          <h2 className="mt-8 font-display text-2xl font-extrabold">Bench</h2>
          <ul className="mt-1 border-t border-chalk/15">
            {bench.map((x) => (
              <PlayerRow key={x.sleeperId} player={x} href={`${base}/${week}/${x.sleeperId}`} />
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
