import Link from "next/link";
import { defaultWeek, getCurrentWeek, getLeagues, getUser, SleeperUnavailableError } from "@/lib/data";
import { safeDecode } from "@/lib/params";
import { EmptyState, SleeperDown, UserNotFound } from "@/components/EmptyState";

export default async function LeaguesPage({ params }: { params: Promise<{ username: string }> }) {
  const { username: raw } = await params;
  const username = safeDecode(raw);
  try {
    const user = await getUser(username);
    if (!user) return <UserNotFound />;
    const { season, week } = await getCurrentWeek();
    const [leagues, latest] = await Promise.all([getLeagues(user.userId, season), defaultWeek(season, week)]);
    return (
      <main className="pt-6">
        <h1 className="font-display text-5xl font-black leading-none">{user.displayName || username}</h1>
        <p className="mt-2 text-chalk-dim">Pick a league. We&apos;ll open Week {latest}, the latest week with play-by-play loaded.</p>
        {leagues.length === 0 ? (
          <EmptyState title={`No ${season} leagues found`} body="This username has no NFL leagues on Sleeper this season." href="/" action="Try another username" />
        ) : (
          <ul className="mt-6 border-t border-chalk/15">
            {leagues.map((l) => (
              <li key={l.leagueId}>
                <Link
                  href={`/u/${encodeURIComponent(username)}/${l.leagueId}/${latest}`}
                  className="flex items-center justify-between border-b border-chalk/15 py-5 text-xl font-semibold active:bg-turf-2"
                >
                  <span className="truncate">{l.name}</span>
                  <span className="num shrink-0 pl-3 font-display text-lg text-chalk-dim">Week {latest}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    );
  } catch (err) {
    if (err instanceof SleeperUnavailableError) return <SleeperDown />;
    throw err;
  }
}
