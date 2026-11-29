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
    // From `lg` up the editor uses the whole width and fills the window's height: canvas, side
    // panel and a resizable preview side by side. `pt-8` (2rem) and `lg:pb-4` (1rem) are the 3rem
    // the editor's height leaves out (EDITOR_HEIGHT in funnel-editor.tsx): change them together.
    <main className="mx-auto flex max-w-5xl flex-col gap-5 px-4 pt-8 pb-16 lg:max-w-none lg:px-8 lg:pb-4">
      <FunnelEditor slug={slug} />
    </main>
  );
}
