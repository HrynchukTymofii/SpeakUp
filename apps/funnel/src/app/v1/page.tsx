import type { Metadata } from "next";
import { V1App } from "@/funnels/v1/V1App";

export const metadata: Metadata = { title: "Unmuted v1" };

/** The Unmuted v1 funnel (unmuted_v1_funnel_spec.md), built next to the quiz at /. */
export default function Page() {
  return (
    <>
      <link rel="preload" as="image" href="/img/people/p-man-mid.webp?v=2" fetchPriority="high" />
      <link
        rel="preload"
        as="image"
        href="/img/people/p-woman-blonde-mid.webp?v=2"
        fetchPriority="high"
      />
      <V1App />
    </>
  );
}
