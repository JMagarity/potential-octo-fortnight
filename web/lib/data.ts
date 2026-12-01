// Single import point for pages. Production calls go straight to the real
// modules; with SNAP_FIXTURES=1 (Playwright only) they are served from
// e2e/fixtures instead.
import * as db from "@/lib/db";
import * as review from "@/lib/review";
import * as sleeper from "@/lib/sleeper";
import { pickDefaultWeek } from "@/lib/week";

// NODE_ENV is inlined at build time, so the fixture import is dropped from production bundles.
const fixtures = process.env.NODE_ENV !== "production" && process.env.SNAP_FIXTURES === "1";
// The literal NODE_ENV check lets the bundler drop this import from production builds.
async function fx() {
  if (process.env.NODE_ENV === "production") throw new Error("fixtures are disabled in production");
  return import("@/e2e/fixtures/adapter");
}

export const getUser: typeof sleeper.getUser = (u) => (fixtures ? fx().then((m) => m.getUser(u)) : sleeper.getUser(u));
export const getLeagues: typeof sleeper.getLeagues = (id, s) =>
  fixtures ? fx().then((m) => m.getLeagues(id)) : sleeper.getLeagues(id, s);
export const getCurrentWeek: typeof sleeper.getCurrentWeek = () =>
  fixtures ? fx().then((m) => m.getCurrentWeek()) : sleeper.getCurrentWeek();
export const buildTeamReview: typeof review.buildTeamReview = (u, l, w) =>
  fixtures ? fx().then((m) => m.buildTeamReview(u, l, w)) : review.buildTeamReview(u, l, w);
export { SleeperUnavailableError } from "@/lib/sleeper";

export const latestLoadedWeek: typeof db.latestLoadedWeek = (s) =>
  fixtures ? fx().then((m) => m.latestLoadedWeek(s)) : db.latestLoadedWeek(s);

/** The week the league picker opens: newest loaded week, capped at Sleeper's current week (see pickDefaultWeek). */
export async function defaultWeek(season: number, sleeperWeek: number): Promise<number> {
  return pickDefaultWeek(await latestLoadedWeek(season), sleeperWeek);
}
