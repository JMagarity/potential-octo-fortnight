import Link from "next/link";

export function EmptyState({ title, body, href, action }: { title: string; body?: string; href?: string; action?: string }) {
  return (
    <div className="mt-6 rounded-lg border border-dashed border-chalk/25 p-6" role="status">
      <h1 className="font-display text-3xl font-extrabold leading-none">{title}</h1>
      {body && <p className="mt-3 text-chalk-dim">{body}</p>}
      {href && action && (
        <Link href={href} className="mt-5 inline-block rounded-md bg-chalk px-4 py-2.5 font-semibold text-turf">
          {action}
        </Link>
      )}
    </div>
  );
}

export const USER_NOT_FOUND = "We couldn't find that Sleeper user";
export const SLEEPER_DOWN = "Sleeper isn't responding — try again in a minute";

export function UserNotFound() {
  return <EmptyState title={USER_NOT_FOUND} body="Check the spelling of your username — it's the one in your Sleeper profile." href="/" action="Try another username" />;
}

export const LEAGUE_NOT_FOUND = "We couldn't find that league for this user.";

export function LeagueNotFound({ href }: { href: string }) {
  return <EmptyState title={LEAGUE_NOT_FOUND} body="The league ID may be mistyped, or this username isn't in that league." href={href} action="Pick a league" />;
}

export const NO_MATCHUP = "No matchup for this week.";

export function NoMatchup({ href, week }: { href: string; week: number }) {
  return <EmptyState title={NO_MATCHUP} body={`Sleeper has no Week ${week} matchup for this team.`} href={href} action="Pick another week" />;
}

export function SleeperDown() {
  return <EmptyState title={SLEEPER_DOWN} body="Sleeper's servers didn't answer. Your data is fine; reload in a moment." />;
}
