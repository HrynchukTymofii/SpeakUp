import { redirect } from "next/navigation";

/** proxy.ts already sends "/" to the funnels list; this covers a request that skipped it. */
export default function Home() {
  redirect("/funnels");
}
