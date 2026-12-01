export type StatLine = {
  gameId: string;
  playId: number;
  qtr: number;
  clock: string;
  description: string;
  yardline100: number | null;
  epa: number | null;
  yac: number | null;
  stats: Record<string, number>;
};

export type PointSource = "td" | "yards" | "receptions" | "other";

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

function sourceOf(key: string): PointSource {
  if (key.endsWith("_td")) return "td";
  if (key.endsWith("_yd")) return "yards";
  if (key === "rec") return "receptions";
  return "other";
}

/** Σ stat × league setting; keys missing from either side contribute 0. */
export function scorePlay(stats: Record<string, number>, settings: Record<string, number>): number {
  let total = 0;
  for (const [key, value] of Object.entries(stats)) {
    const weight = settings[key];
    if (typeof weight === "number") total += value * weight;
  }
  return round2(total);
}

export function breakdownPlayer(
  lines: StatLine[],
  settings: Record<string, number>,
  officialTotal: number,
): {
  plays: (StatLine & { points: number })[];
  bySource: Record<PointSource, number>;
  playSum: number;
  adjustment: number;
  total: number;
} {
  const raw: Record<PointSource, number> = { td: 0, yards: 0, receptions: 0, other: 0 };
  const plays = lines.map((l) => {
    for (const [key, value] of Object.entries(l.stats)) {
      const weight = settings[key];
      if (typeof weight === "number") raw[sourceOf(key)] += value * weight;
    }
    return { ...l, points: scorePlay(l.stats, settings) };
  });
  const playSum = round2(plays.reduce((s, p) => s + p.points, 0));
  return {
    plays,
    bySource: {
      td: round2(raw.td),
      yards: round2(raw.yards),
      receptions: round2(raw.receptions),
      other: round2(raw.other),
    },
    playSum,
    adjustment: round2(officialTotal - playSum),
    total: officialTotal,
  };
}
