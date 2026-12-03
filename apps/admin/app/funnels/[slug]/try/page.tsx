import type { Metadata } from "next";
import { TryFunnel } from "./try-funnel";

export const metadata: Metadata = { title: "Test run — SpeakUp admin" };

/** `/funnels/<slug>/try`: an admin goes through the funnel before launch, in memory. */
export default async function TryFunnelPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <TryFunnel slug={slug} />;
}
