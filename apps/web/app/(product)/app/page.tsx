import { PathView } from "./path-view";

/** The home tab: the Path (or the Library content, until the API and the seed serve the Path). */
export default function PathPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 pt-6">
      <PathView />
    </main>
  );
}
