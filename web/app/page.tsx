import { redirect } from "next/navigation";

async function go(form: FormData) {
  "use server";
  const name = String(form.get("username") ?? "").trim();
  if (name) redirect(`/u/${encodeURIComponent(name)}`);
}

export default function Home() {
  return (
    <main className="pt-10">
      <h1 className="font-display text-6xl font-black leading-[0.92] sm:text-7xl">See where every fantasy point came from.</h1>
      <p className="mt-5 max-w-sm text-chalk-dim">
        Enter your Sleeper username. We split each player&apos;s week into touchdowns, yards and catches, play by play.
      </p>
      <form action={go} className="mt-8 flex flex-col gap-3">
        <label htmlFor="username" className="text-sm font-semibold">
          Sleeper username
        </label>
        <input
          id="username"
          name="username"
          required
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="rounded-md border border-chalk/30 bg-turf-2 px-4 py-3 text-lg text-chalk placeholder:text-chalk-dim/70"
          placeholder="e.g. joey"
        />
        <button type="submit" className="rounded-md bg-gold px-4 py-3 text-lg font-bold text-turf active:brightness-90">
          Review my team
        </button>
      </form>
    </main>
  );
}
