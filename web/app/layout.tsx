import type { Metadata, Viewport } from "next";
import "@fontsource-variable/big-shoulders-display";
import "@fontsource-variable/hanken-grotesk";
import "./globals.css";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Snap Review — where did my fantasy points come from",
  description: "See where every fantasy point came from, play by play, for your Sleeper team.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0d2217" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <div className="mx-auto min-h-dvh w-full max-w-xl px-4 pb-16">
          <header className="flex items-center justify-between py-4">
            <Link href="/" className="font-display text-xl font-extrabold tracking-wide text-chalk">
              Snap Review
            </Link>
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
