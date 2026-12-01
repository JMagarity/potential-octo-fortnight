// Test-only data source. Selected by lib/data.ts when SNAP_FIXTURES=1.
import { SleeperUnavailableError } from "@/lib/sleeper";
import type { TeamReview } from "@/lib/review";
import data from "./data.json";

const d = data as unknown as {
  state: { season: number; week: number };
  users: Record<string, { userId: string; displayName: string }>;
  down: string[];
  leagues: Record<string, { leagueId: string; name: string }[]>;
  reviews: Record<string, TeamReview extends { team: infer T } ? T : never>;
};

function guard(username: string) {
  if (d.down.includes(username.toLowerCase())) throw new SleeperUnavailableError("fixture: down");
}

export async function getUser(username: string) {
  guard(username);
  return d.users[username.toLowerCase()] ?? null;
}
export async function getLeagues(userId: string) {
  return d.leagues[userId] ?? [];
}
export async function getCurrentWeek() {
  return d.state;
}
export async function buildTeamReview(username: string, leagueId: string): Promise<TeamReview> {
  if (d.down.includes(username.toLowerCase())) return { kind: "sleeper_down" };
  if (!d.users[username.toLowerCase()]) return { kind: "user_not_found" };
  const team = d.reviews[leagueId];
  if (!team) return { kind: "league_not_found" };
  return { kind: "ok", team };
}
