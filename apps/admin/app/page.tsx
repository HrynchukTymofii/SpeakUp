import { redirect } from "next/navigation";

/** proxy.ts already sends "/" to the plans; this covers a request that skipped it. */
export default function Home() {
  redirect("/plans");
}
