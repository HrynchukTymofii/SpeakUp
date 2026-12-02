"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ConsentBanner } from "@/components/funnel/ConsentBanner";
import { Sheet, cx } from "@/components/ui/ui";
import { DEMO_TOOLS, LEGAL_LINE, SUPPORT_EMAIL } from "@/config/funnel";
import type { PlanId, PricePlan } from "@/services/types";
import { COPY } from "../../v1/content";
import { PW2, POPULAR_PLAN, fineText, legalText, planRows } from "../../v1/paywall-v2";
import { trackInitiateCheckout } from "../../v1/pixel";
import { usePlans } from "../../v1/plans";
import {
  CheckoutBody,
  STRIPE_KEY,
  mmss,
  priced,
  useCountdown,
  useScrolled,
} from "../../v1/screens/Paywall";
import { TIMER_MS } from "../../v1/state";
import { cap } from "../engine";
import { READINGS, readings, targets } from "../gap/score";
import { gapWeeks, momentRows } from "../plan";
import { nextYour } from "../shared";
import { scenes } from "../art";
import { trackV3, updateV3 } from "../state";
import type { Answers, PaywallStep } from "../types";
import { ReadingBar } from "./Beats";
import { Btn, Shell, type V3Props } from "./parts";
import { ScoreNow } from "./Result";
import { BeforeAfter, Scene } from "./Visuals";
import s from "./v3.module.css";

/** What differs between the two paywalls in words; the structure (below) is shared. */
const WORDS = {
  "v3-moment": {
    cta: "Get my plan",
    personal: "Built from what you told us",
    again: "Next time, say it.",
  },
  "v3-gap": {
    cta: "Start closing the gap",
    personal: "Where your plan aims",
    again: "Close the gap.",
  },
} as const;

/** The three plans as a column of radio cards: first payment, the old price crossed out, one price per day. */
function Plans({
  plans,
  selected,
  expired,
  onSelect,
}: {
  plans: PricePlan[];
  selected: PlanId;
  expired: boolean;
  onSelect: (id: PlanId) => void;
}) {
  return (
    <div className={s.plans} role="radiogroup" aria-label="Choose your plan">
      {planRows(plans, selected, "h", expired).map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={p.on}
          className={cx(s.plan, p.on && s.on, p.label && s.planTagged)}
          onClick={() => onSelect(p.id)}
        >
          {p.label && <span className={s.planTag}>{p.label}</span>}
          <span className={s.planDot} aria-hidden="true" />
          <span className={s.planMain}>
            <b>{cap(p.name)}</b>
            <span>
              {p.strike && <s>{p.strike}</s>} {p.today}
            </span>
          </span>
          <span className={s.planDay}>
            <b>{p.perDay}</b>
            <small>per day</small>
          </span>
        </button>
      ))}
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className={s.section}>
      <h2 className={s.h2}>{title}</h2>
      {sub && <p className={s.sectionSub}>{sub}</p>}
      {children}
    </section>
  );
}

/** The Moment: each answer next to what the plan does about it. */
function SaidPlan({ a }: { a: Answers }) {
  return (
    <ul className={s.said}>
      {momentRows(a).map((r, i) => (
        <li key={r.said} style={{ "--i": i } as CSSProperties}>
          <p className={s.saidYou}>
            <span>“{r.said}”</span>
          </p>
          <p className={s.saidPlan}>{r.plan}</p>
        </li>
      ))}
    </ul>
  );
}

/** The Gap: the four readings with their targets, then the first four weeks in order. */
function GapPlan({ a }: { a: Answers }) {
  const r = readings(a);
  const t = targets(a);
  return (
    <>
      <ul className={s.readings}>
        {READINGS.map((k, i) => (
          <ReadingBar key={k} k={k} value={r[k]} target={t[k]} i={i} />
        ))}
      </ul>
      <h3 className={s.h3}>Your first four weeks</h3>
      <ol className={s.weeks}>
        {gapWeeks(a).map(([head, text], i) => (
          <li key={head}>
            <b>Week {i + 1}</b>
            <div>
              <h4>{head}</h4>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

/**
 * The v3 paywall. One structure, two looks:
 * timer bar (on scroll) → the visitor's own result → plans + button → what the plan does with their answers →
 * what every plan includes → reviews (draft: demo only) → questions → plans again with the renewal terms →
 * the money-back guarantee → legal footer. Plans, prices, the ended-timer prices and checkout are v1's.
 */
export function Paywall({
  st,
  def,
  step,
  c,
  showReviews = DEMO_TOOLS || !COPY.paywall.reviewsDraft,
}: V3Props<PaywallStep> & { showReviews?: boolean }) {
  const a = c.a;
  const gap = def.id === "v3-gap";
  const W = WORDS[def.id];
  const left = useCountdown(st.timerEndsAt);
  const expired = st.timerEndsAt != null && left === 0;
  const plans = priced(usePlans(), expired);
  const plan = plans.find((x) => x.id === (st.planId ?? POPULAR_PLAN)) ?? plans[0];
  const [checkout, setCheckout] = useState(false);
  const scrolled = useScrolled();

  useEffect(() => {
    if (!st.timerEndsAt) updateV3((x) => ({ ...x, timerEndsAt: Date.now() + TIMER_MS }));
    trackV3("v3_paywall_viewed", { plan: st.planId ?? POPULAR_PLAN });
    // Once per paywall view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (expired) trackV3("v3_timer_expired");
  }, [expired]);

  const select = (id: PlanId) => {
    updateV3((x) => ({ ...x, planId: id }));
    trackV3("v3_plan_selected", { plan: id });
  };
  const open = () => {
    trackV3("v3_checkout_opened", { plan: plan.id });
    trackInitiateCheckout(plan, st);
    setCheckout(true);
  };
  const toPlans = () =>
    document.getElementById("v3-plans")?.scrollIntoView({ behavior: "smooth", block: "start" });

  const offer = (legal: boolean) => (
    <>
      <Plans plans={plans} selected={plan.id} expired={expired} onSelect={select} />
      <Btn className={s.payBtn} onClick={open}>
        {W.cta}
      </Btn>
      <p className={s.fine}>{legal ? legalText(plan) : fineText(plan, "h")}</p>
    </>
  );

  return (
    <Shell st={st} def={def} step={step} className={s.paywall}>
      <div className={cx(s.timer, scrolled && s.timerOn)} aria-hidden={!scrolled}>
        <p>
          {expired ? PW2.expired : PW2.timer} {!expired && <b>{mmss(left)}</b>}
        </p>
        <button type="button" tabIndex={scrolled ? 0 : -1} onClick={toPlans}>
          See plans
        </button>
      </div>

      {gap ? (
        <>
          <h1 className={s.resultTitle}>Your plan to close the gap.</h1>
          <ScoreNow a={a} />
          <Scene name={scenes(a).pos} />
        </>
      ) : (
        <>
          <h1 className={s.resultTitle}>
            {c.name ? `${c.name}, this` : "This"} is the plan for {nextYour(a)}.
          </h1>
          <BeforeAfter a={a} />
        </>
      )}

      <div id="v3-plans" className={s.offer}>
        <p className={s.offerNote}>
          {expired ? PW2.expired : "Intro price on your first payment. No trial, cancel anytime."}
        </p>
        {offer(false)}
      </div>

      <Section title={W.personal}>{gap ? <GapPlan a={a} /> : <SaidPlan a={a} />}</Section>

      <Section title="What every plan includes">
        <ul className={s.unlock}>
          {PW2.unlock.map(([head, text]) => (
            <li key={head}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M5 10.5l3.4 3.4L15 7" />
              </svg>
              <div>
                <b>{head}</b>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      {showReviews && (
        <Section title="What people say" sub={PW2.draftNote}>
          <ul className={s.reviews}>
            {PW2.reviews.slice(0, 3).map((r) => (
              <li key={r.who}>
                <b>{r.title}</b>
                <p>{r.text}</p>
                <span>{r.who}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Questions">
        <div className={s.faq}>
          {PW2.faq.map(([q, text]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{text}</p>
            </details>
          ))}
        </div>
      </Section>

      <Section title={W.again}>
        <div className={s.offer}>{offer(true)}</div>
      </Section>

      <section className={s.guarantee}>
        <h2 className={s.h2}>{PW2.moneyBack.title}</h2>
        <p>{PW2.moneyBack.body}</p>
        <p>
          {PW2.moneyBack.ask.replace("{email}", SUPPORT_EMAIL)}{" "}
          <a href="/legal/subscription">{PW2.moneyBack.link}</a>.
        </p>
      </section>

      <footer className={s.footer}>
        <nav aria-label="Legal">
          <a href="/legal/terms">Terms of Service</a>
          <a href="/legal/privacy">Privacy Policy</a>
          <a href="/legal/subscription">Subscription Terms</a>
          <a href={`mailto:${SUPPORT_EMAIL}`}>Contact us</a>
        </nav>
        <p>
          © {new Date().getFullYear()} {LEGAL_LINE}
        </p>
      </footer>
      <ConsentBanner placement="floating" at="paywall" />

      {checkout && (
        <Sheet label={COPY.paywall.payTitle} onClose={() => setCheckout(false)}>
          <CheckoutBody
            plan={plan}
            stripeKey={STRIPE_KEY}
            email={st.email ?? ""}
            onClose={() => setCheckout(false)}
            track={trackV3}
          />
        </Sheet>
      )}
    </Shell>
  );
}
