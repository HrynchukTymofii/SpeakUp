"use client";

import type { FunnelTemplateContent } from "@speakup/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { CheckoutTerms } from "@/components/checkout-terms";
import { Icon } from "@/components/icons";
import { PlanCheckout } from "@/components/plan-options";
import { track } from "../analytics";
import { funnelApi } from "../api";
import { fillText, reflectionNumbers } from "../personalize";
import { useIsFunnelPreview } from "../preview";
import { useFunnelStore } from "../store";
import type { FunnelContext } from "../types";
import { StepHeading, Tick } from "../ui";
import { ScreenArt } from "./art";
import { answerLabels, NowGoalChart } from "./profile-plan-steps";

type Content = FunnelTemplateContent<"paywall">;

/** Whether a paywall uses the Unmuted sections (else the original paywall is drawn). */
export const hasPaywallSections = (content: Content) =>
  Object.keys(content).some((key) => key !== "plans");

/** mm:ss left until `end`, from `now`. */
const left = (end: number, now: number) => {
  const seconds = Math.max(0, Math.round((end - now) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

/**
 * The paywall's countdown: the deadline is the API's (set once per session), so a reload never
 * restarts it, and when it ends the intro prices are really gone (the API sells full prices).
 */
function useOffer(enabled: boolean) {
  const token = useFunnelStore((s) => s.guestToken);
  const offer = useQuery({
    queryKey: ["funnel-offer", token],
    queryFn: () => funnelApi.offer(token ?? ""),
    enabled: enabled && token !== null,
    staleTime: Infinity,
    retry: 2,
  });
  const [now, setNow] = useState(() => Date.now());
  const end = offer.data?.expiresAt ? Date.parse(offer.data.expiresAt) : null;
  const over = end !== null && now >= end;
  // Counted when it runs out in front of the visitor, not when an old offer is loaded.
  const ranOut = end !== null && over && now - end < 5_000;
  useEffect(() => {
    if (ranOut) track("timer_expired");
  }, [ranOut]);
  useEffect(() => {
    if (end === null || over) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [end, over]);
  return { end, over, text: end === null ? null : left(end, now) };
}

/**
 * The Unmuted paywall (spec §31): a sticky countdown, the plan recap and Now → Goal chart, a plan
 * picker with the fine print, social proof, what's inside, a science line, the guarantee, an FAQ
 * and a second place to buy. Two columns, the picker sticky on the right, once the funnel is at
 * least 1024 px wide (its `funnel` container: the window, or the editor's frame).
 */
export function PaywallV2({
  content,
  ctx,
  guestCheckout,
  onActivated,
  freeExit,
}: {
  content: Content;
  ctx: FunnelContext;
  guestCheckout: ((planId: string) => Promise<{ url: string }>) | undefined;
  onActivated: () => void;
  freeExit: React.ReactNode;
}) {
  const preview = useIsFunnelPreview();
  const offer = useOffer(content.timer !== undefined && !preview);
  const [chosen, setChosen] = useState<string | null>(null);
  // "Today" is read once per screen, so the goal's date doesn't move while it's shown.
  const [today] = useState(() => new Date());
  const text = (value: string) => fillText(value, ctx);

  const picker = (
    <div className="flex flex-col gap-3">
      <PlanCheckout
        placement="funnel"
        ids={content.plans?.ids}
        preselected={content.plans?.preselected}
        highlighted={content.plans?.highlighted}
        guestCheckout={guestCheckout}
        onActivated={onActivated}
        chosen={chosen}
        onChoose={setChosen}
        withoutIntro={offer.over}
      />
      <div className="flex flex-col gap-1">
        <p className="text-center text-xs text-muted">Renews automatically. Cancel anytime.</p>
        <CheckoutTerms />
      </div>
    </div>
  );

  const chart = (() => {
    if (!content.chart) return null;
    const { days = 28 } = reflectionNumbers(content.chart, ctx, today);
    const date = new Date(today.getTime() + days * 86_400_000).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    return (
      <NowGoalChart
        now={answerLabels(ctx, content.chart.now) || "Today"}
        goal={answerLabels(ctx, content.chart.goal) || "Confident"}
        date={date}
      />
    );
  })();

  return (
    <div className="paywall-wide flex flex-1 flex-col gap-5 pb-6">
      {offer.text && (
        <p
          role="timer"
          className="sticky top-0 z-10 -mx-4 bg-ink px-4 py-3 text-center text-sm font-bold text-page"
        >
          {offer.over
            ? "Your personal discount has ended"
            : `Your personal discount is reserved for ${offer.text}`}
        </p>
      )}
      <div className="flex flex-col gap-5 @5xl/funnel:grid @5xl/funnel:grid-cols-[minmax(0,1fr)_400px] @5xl/funnel:items-start @5xl/funnel:gap-10">
        <div className="flex flex-col gap-5">
          <StepHeading title={content.heading ? text(content.heading) : "Your plan is ready"} />
          {content.recap && content.recap.length > 0 && (
            <ul className="flex flex-col gap-2.5 rounded-3xl bg-card p-5 shadow-soft-sm">
              {content.recap.map((row) => (
                <li key={row.label} className="flex items-start gap-3">
                  <Tick />
                  <span className="flex flex-col">
                    <span className="text-sm text-muted">{row.label}</span>
                    <span className="font-bold text-ink">{text(row.value)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {chart}
          {/* Phones: the first place to buy comes right after the plan. */}
          <div className="@5xl/funnel:hidden">{picker}</div>
          {(content.rating || content.reviews) && (
            <section aria-label="What people say" className="flex flex-col gap-3">
              {content.rating && <p className="font-bold text-ink">{text(content.rating)}</p>}
              {content.reviews?.map((review) => (
                <figure key={review.author} className="rounded-3xl bg-card p-5 shadow-soft-sm">
                  <blockquote className="text-ink">“{text(review.quote)}”</blockquote>
                  <figcaption className="mt-1 text-sm font-semibold text-muted">
                    {review.author}
                  </figcaption>
                </figure>
              ))}
            </section>
          )}
          {(content.video || content.inside) && (
            <section aria-label="What's inside" className="flex flex-col gap-3">
              <h2 className="font-display text-xl font-bold text-ink">What&apos;s inside</h2>
              {content.video && <ScreenArt video={content.video} />}
              {content.inside && (
                <ul className="flex flex-col gap-2">
                  {content.inside.map((line) => (
                    <li key={line} className="flex gap-3 text-ink">
                      <Tick />
                      {text(line)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {content.science && <p className="text-sm text-muted">{text(content.science)}</p>}
          {content.guarantee && (
            <p className="flex items-center gap-3 rounded-3xl bg-sage p-4 font-bold text-on-pastel">
              <Icon name="check" className="size-5 shrink-0" strokeWidth={2.5} />
              {text(content.guarantee)}
            </p>
          )}
          {content.faq && content.faq.length > 0 && (
            <section aria-label="Questions" className="flex flex-col gap-2">
              {content.faq.map((item) => (
                <details
                  key={item.question}
                  className="rounded-[20px] border border-line bg-card p-4 text-sm"
                >
                  <summary className="cursor-pointer font-bold">{item.question}</summary>
                  <p className="mt-2 leading-relaxed text-muted">{text(item.answer)}</p>
                </details>
              ))}
            </section>
          )}
          {/* Phones: the second place to buy, after the reasons to. */}
          <div className="@5xl/funnel:hidden">{picker}</div>
          {freeExit}
        </div>
        {/* Wide screens: the picker stays in view beside everything else. */}
        <aside className="hidden @5xl/funnel:sticky @5xl/funnel:top-16 @5xl/funnel:block">
          {picker}
        </aside>
      </div>
    </div>
  );
}
