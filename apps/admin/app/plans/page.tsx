import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { PlansView } from "./plans-view";

export const metadata: Metadata = { title: "Plans — SpeakUp admin" };

export default function PlansPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 pt-8 pb-16">
      <BackLink href="/funnels">All funnels</BackLink>
      <PlansView />
    </main>
  );
}
