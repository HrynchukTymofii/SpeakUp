import type { Metadata } from "next";
import { Paywall } from "./Paywall";

export const metadata: Metadata = { title: "Your plan" };

export default function Page() {
  return <Paywall />;
}
