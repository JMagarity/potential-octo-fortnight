const BASE = "https://api.sleeper.app/v1";
const SLOW = 3600; // user / leagues / league
const FAST = 300; // rosters / matchups / state

export class SleeperUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SleeperUnavailableError";
  }
}

/** Fetch JSON. Returns `undefined` for a 404 only when allowNotFound is set. */
async function get(path: string, revalidate: number, allowNotFound = false): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { next: { revalidate } });
  } catch (err) {
    throw new SleeperUnavailableError(`Sleeper request failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (allowNotFound && res.status === 404) return undefined;
  if (!res.ok) throw new SleeperUnavailableError(`Sleeper returned HTTP ${res.status} for ${path}`);
  try {
    return await res.json();
  } catch {
    throw new SleeperUnavailableError(`Sleeper returned an unreadable response for ${path}`);
  }
}

function bad(path: string): never {
  throw new SleeperUnavailableError(`Sleeper returned an unexpected response shape for ${path}`);
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export async function getUser(username: string): Promise<{ userId: string; displayName: string } | null> {
  const path = `/user/${encodeURIComponent(username)}`;
  const body = await get(path, SLOW, true);
  if (body === undefined || body === null) return null;
  if (!isObj(body) || body.user_id == null) bad(path);
  return { userId: String(body.user_id), displayName: String(body.display_name ?? body.username ?? "") };
}

export async function getLeagues(userId: string, season: number): Promise<{ leagueId: string; name: string }[]> {
  const path = `/user/${encodeURIComponent(userId)}/leagues/nfl/${season}`;
  const body = await get(path, SLOW);
  if (body === null) return [];
  if (!Array.isArray(body)) bad(path);
  return body.filter(isObj).map(l => ({ leagueId: String(l.league_id), name: String(l.name ?? "") }));
}

export async function getLeague(leagueId: string): Promise<{ name: string; scoringSettings: Record<string, number> } | null> {
  const path = `/league/${encodeURIComponent(leagueId)}`;
  const body = await get(path, SLOW);
  if (body === null || body === undefined) return null;
  if (!isObj(body)) bad(path);
  const scoring = isObj(body.scoring_settings) ? (body.scoring_settings as Record<string, number>) : {};
  return { name: String(body.name ?? ""), scoringSettings: scoring };
}

export async function getUserRoster(
  leagueId: string,
  userId: string,
): Promise<{ rosterId: number; starters: string[]; players: string[] } | null> {
  const path = `/league/${encodeURIComponent(leagueId)}/rosters`;
  const body = await get(path, FAST);
  if (body === null) return null;
  if (!Array.isArray(body)) bad(path);
  const mine = body.filter(isObj).find(r => {
    const co = Array.isArray(r.co_owners) ? r.co_owners : [];
    return String(r.owner_id) === userId || co.some(c => String(c) === userId);
  });
  if (!mine) return null;
  const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
  return { rosterId: Number(mine.roster_id), starters: strs(mine.starters), players: strs(mine.players) };
}

export async function getMatchupPoints(leagueId: string, week: number, rosterId: number): Promise<Record<string, number>> {
  const path = `/league/${encodeURIComponent(leagueId)}/matchups/${week}`;
  const body = await get(path, FAST);
  if (body === null) return {};
  if (!Array.isArray(body)) bad(path);
  const mine = body.filter(isObj).find(m => Number(m.roster_id) === rosterId);
  return mine && isObj(mine.players_points) ? { ...(mine.players_points as Record<string, number>) } : {};
}

export async function getCurrentWeek(): Promise<{ season: number; week: number }> {
  const path = "/state/nfl";
  const body = await get(path, FAST);
  if (!isObj(body)) bad(path);
  const season = Number(body.season);
  const week = Number(body.week);
  if (!Number.isFinite(season) || !Number.isFinite(week)) bad(path);
  return { season, week };
}
