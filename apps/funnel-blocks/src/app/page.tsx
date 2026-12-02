import { Header } from "@/components/ui/ui";
import ui from "@/components/ui/ui.module.css";

/** Placeholder until the first block funnel (Unmuted v1) is wired in here. */
export default function Page() {
  return (
    <main className={ui.screen}>
      <Header />
      <div className={`${ui.head} ${ui.stack}`}>
        <h1 className={ui.title}>No funnel here yet.</h1>
        <p className={`${ui.body} ${ui.muted}`}>This app plays funnels built from blocks.</p>
      </div>
    </main>
  );
}
