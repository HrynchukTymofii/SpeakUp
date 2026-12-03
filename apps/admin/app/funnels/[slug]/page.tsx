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
    // Below `lg` this holds the "works on a computer" screen. From `lg` up the editor covers the
    // whole window (EDITOR_WINDOW in funnel-editor.tsx), so this page's padding doesn't show.
    <main className="mx-auto flex max-w-5xl flex-col gap-5 px-4 pt-8 pb-16 lg:max-w-none lg:px-8 lg:pb-4">
      <FunnelEditor slug={slug} />
    </main>
  );
}
