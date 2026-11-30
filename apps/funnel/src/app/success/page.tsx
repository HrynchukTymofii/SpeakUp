import type { Metadata } from "next";
import { Success } from "./Success";

export const metadata: Metadata = { title: "You’re in" };

export default function Page() {
  return <Success />;
}
