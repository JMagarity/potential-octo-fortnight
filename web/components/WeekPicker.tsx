"use client";

import { useRouter } from "next/navigation";

export function WeekPicker({ base, current, selected }: { base: string; current: number; selected: number }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm text-chalk-dim">
      Week
      <select
        value={selected}
        onChange={(e) => router.push(`${base}/${e.target.value}`)}
        className="rounded-md border border-chalk/25 bg-turf-2 px-3 py-2 text-base text-chalk"
      >
        {Array.from({ length: current }, (_, i) => i + 1).map((w) => (
          <option key={w} value={w}>
            {w}
          </option>
        ))}
      </select>
    </label>
  );
}
