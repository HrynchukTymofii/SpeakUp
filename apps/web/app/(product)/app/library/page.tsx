import { LearnView } from "../learn-view";

/**
 * The Library: every course outside the Path, with the warm-up, the speaking check (or the
 * lesson to continue) and the lessons picked for the user.
 */
export default function LibraryPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 pt-6">
      <LearnView heading="Library" />
    </main>
  );
}
