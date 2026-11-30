import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Your personal voice plan — Unmuted",
  // Ad landing flow: keep it out of search results.
  robots: { index: false },
};

/**
 * Mobile-first column: the funnel is mostly opened on phones from ads (SPEC §15.3). Around it, the
 * `funnel` width container: screens that change with width (the paywall's two columns) follow it,
 * so the editor's phone and desktop frames, which are containers too, show what visitors get.
 */
export default function FunnelLayout({ children }: { children: ReactNode }) {
  return (
    <div className="@container/funnel">
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-5">{children}</main>
    </div>
  );
}
