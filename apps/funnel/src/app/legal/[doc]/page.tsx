import type { Metadata } from "next";
import { notFound } from "next/navigation";
import s from "./legal.module.css";

/** Placeholder legal pages (HANDOFF "decide before build" #2). Replace with the real documents before launch. */
const DOCS: Record<string, string> = {
  terms: "Terms of Use",
  privacy: "Privacy Policy",
  subscription: "Subscription Terms",
};

export function generateStaticParams() {
  return Object.keys(DOCS).map((doc) => ({ doc }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ doc: string }>;
}): Promise<Metadata> {
  const { doc } = await params;
  return { title: DOCS[doc] ?? "Legal" };
}

export default async function Legal({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const title = DOCS[doc];
  if (!title) notFound();
  return (
    <main className={s.page}>
      <a href="/" className={s.back}>
        ← Back to the quiz
      </a>
      <h1 className={s.title}>{title}</h1>
      <p className={s.body}>
        Placeholder. The final text from [Legal entity name], [registered address] goes here before
        launch.
      </p>
    </main>
  );
}
