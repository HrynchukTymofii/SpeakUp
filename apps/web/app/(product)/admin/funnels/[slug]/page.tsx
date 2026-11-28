import type { Metadata } from "next";
import { FunnelEditor } from "./funnel-editor";

export const metadata: Metadata = { title: "Edit funnel — SpeakUp admin" };

export default async function AdminFunnelEditorPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    // From `lg` up the editor uses the whole width: the list and a resizable preview side by side.
    // `pt-8` (2rem) is part of the preview's sticky offset in funnel-editor.tsx: change both together.
    <main className="mx-auto flex max-w-5xl flex-col gap-5 px-4 pt-8 pb-16 lg:max-w-none lg:px-8">
      <FunnelEditor slug={slug} />
    </main>
  );
}
