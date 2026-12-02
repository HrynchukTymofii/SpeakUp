"use client";

import { usePlans } from "../plans";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ConsentBanner } from "@/components/funnel/ConsentBanner";
import { Icon } from "@/components/ui/Icon";
import { Img, PrimaryButton, Rich, Sheet, cx, fill, obj, ui } from "@/components/ui/ui";
import { DEMO_TOOLS, LEGAL_LINE, SUPPORT_EMAIL } from "@/config/funnel";
import { videos } from "@/lib/preload";
import { money } from "@/lib/handoff";
import type { PlanId, PricePlan } from "@/services";
import { ARCHETYPES, COPY, PLAN_TOPIC } from "../content";
import { archetype } from "../logic";
import { timerShown } from "../page";
import { trackInitiateCheckout } from "../pixel";
import { TIMER_MS, updateV1, trackV1 } from "../state";
import { Frame, type V1Props } from "./parts";
import { goalLabel } from "./Special";
import { StripePay } from "./StripePay";
import { publishableKey } from "@/lib/stripe-client";
import p from "@/app/plan/paywall.module.css";
import v from "./v1.module.css";

/** Publishable key only (safe in the browser); unset = the checkout sheet explains it isn't connected. */
export const STRIPE_KEY = publishableKey();

/** Spec §4.31: the middle plan (slot `w4`, 3 months) is "Most popular" and preselected. */
const POPULAR: PlanId = "w4";

/** Discount prices until the timer ends; then the real full price (spec: "This must be real, not fake"). */
export function priced(plans: PricePlan[], expired: boolean): PricePlan[] {
  return expired
    ? plans.map((x) =>
        x.strikeAmount
          ? {
              ...x,
              introAmount: x.strikeAmount,
              perDay: Math.round((x.perDay * x.strikeAmount) / x.introAmount),
              strikeAmount: null,
            }
          : x,
      )
    : plans;
}

export function useCountdown(endsAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return endsAt ? Math.max(0, endsAt - now) : TIMER_MS;
}

/** Whether the page is scrolled far enough to show the timer; null until mounted (no window on the server). */
export function useScrolled(): boolean | null {
  const [shown, setShown] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () => setShown(timerShown(window.scrollY));
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);
  return shown;
}

export const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** 31 · Paywall: video, recap, "Your plan" tabs, plans + CTA, reviews, science, guarantee, FAQ, plans again. No back button. */
export function Paywall({ st }: V1Props) {
  const P = COPY.paywall;
  const a = st.answers;
  const left = useCountdown(st.timerEndsAt);
  const expired = st.timerEndsAt != null && left === 0;
  const plans = priced(usePlans(), expired);
  const plan = plans.find((x) => x.id === (st.planId ?? POPULAR)) ?? plans[0];
  const [checkout, setCheckout] = useState(false);
  const scrolled = useScrolled();

  useEffect(() => {
    if (!st.timerEndsAt) updateV1((s) => ({ ...s, timerEndsAt: Date.now() + TIMER_MS }));
    trackV1("v1_paywall_viewed", { plan: st.planId ?? POPULAR });
    // Once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (expired) trackV1("v1_timer_expired");
  }, [expired]);

  const recap: [string, string][] = [
    [P.recap.profile, ARCHETYPES[archetype(a)].name],
    [P.recap.focus, goalLabel(a)],
    [P.recap.daily, fill(P.minutes, { min: a.minutes_per_day ?? "10" })],
  ];
  const choose = (id: PlanId) => {
    updateV1((s) => ({ ...s, planId: id }));
    trackV1("v1_plan_selected", { plan: id });
  };
  const open = (from: string) => {
    trackV1("v1_checkout_started", {
      from,
      plan: plan.id,
      price: plan.introAmount,
    });
    trackInitiateCheckout(plan, st);
    setCheckout(true);
  };
  const fine = fill(P.fine, {
    intro: money(plan.introAmount),
    period: plan.introLabel.replace(/^for /, ""),
    renew: money(plan.renewAmount),
    renewPeriod: plan.renewLabel,
  });

  return (
    <Frame st={st} className={p.page}>
      {/* On <body>: the screen's slide-in transform would pin a fixed bar to the column, not the window. */}
      {scrolled !== null &&
        createPortal(
          <div
            className={cx(v.timerBar, scrolled && v.timerShown, expired && v.timerOff)}
            role="timer"
            aria-live="off"
            aria-hidden={!scrolled}
          >
            {expired ? (
              P.expired
            ) : (
              <>
                {P.timer} <b>{mmss(left)}</b>
              </>
            )}
          </div>,
          document.body,
        )}

      {P.video ? (
        <video
          className={v.payVideo}
          src={videos.src(P.video)}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
        />
      ) : (
        <div className={cx(v.payVideo, v.payVideoEmpty)} data-video="placeholder">
          <span className={v.sciPlay}>
            <Icon name="play" size={22} stroke={2.2} />
          </span>
          {P.videoPlaceholder}
        </div>
      )}

      <section className={p.top}>
        <h1 className={p.h1}>{P.title}</h1>
        <ul className={cx(ui.card, p.summary)}>
          {recap.map(([key, val]) => (
            <li key={key} className={p.sumRow}>
              <span className={p.okDot}>
                <Icon name="check" size={13} stroke={3.2} />
              </span>
              <span className={p.sumKV}>
                <span>{key}</span>
                <span>{val}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <PlanShowcase
        goal={PLAN_TOPIC[a.situation ?? ""] ?? P.yourPlan.fallbackTopic}
        period={plan.introLabel.replace(/^for /, "")}
        minutes={a.minutes_per_day ?? "10"}
      />

      <section className={cx(p.section, p.gap12)}>
        <h2 className={p.h2} id="v1-plans">
          {P.choose}
        </h2>
        <PlanList plans={plans} value={plan.id} onChange={choose} label="v1-plans" />
      </section>
      <div className={p.cta}>
        <PrimaryButton onClick={() => open("top")}>{P.cta}</PrimaryButton>
        <p className={cx(ui.small, v.payLine)}>{P.pay}</p>
        <p className={ui.small}>{fine}</p>
      </div>

      <DraftReviews show={DEMO_TOOLS || !P.reviewsDraft} />

      <section className={cx(ui.card, p.research)} aria-label="Research">
        <p className={ui.body}>
          <Rich text={P.science} />
        </p>
        <span className={ui.small}>{P.scienceSource}</span>
      </section>

      <section className={cx(ui.card, p.guarantee)}>
        <span className={p.ribbon} aria-hidden="true">
          <Img src={obj("ribbon")} />
        </span>
        <span className={p.guaranteeText}>
          <h2>{P.guarantee}</h2>
          <span>{P.guaranteeBody}</span>
        </span>
      </section>

      <section className={cx(p.sectionWide, p.gap12)} aria-labelledby="v1-faq">
        <h2 className={p.h2} id="v1-faq">
          {P.faqTitle}
        </h2>
        <Faq />
      </section>

      <section className={cx(p.sectionWide, p.gap12)} aria-label={P.again}>
        <h2 className={p.h2}>{P.again}</h2>
        <PlanList plans={plans} value={plan.id} onChange={choose} label="v1-plans" />
        <PrimaryButton className={p.ctaAgain} onClick={() => open("bottom")}>
          {P.cta}
        </PrimaryButton>
        <p className={ui.small}>{fine}</p>
      </section>

      <footer className={p.footer}>
        <span>Support: {SUPPORT_EMAIL}</span>
        <div className={p.links}>
          <a href="/legal/terms">Terms</a>
          <a href="/legal/privacy">Privacy</a>
          <a href="/legal/subscription">Subscription terms</a>
        </div>
        <span>
          © {new Date().getFullYear()} {LEGAL_LINE}
        </span>
      </footer>
      <ConsentBanner placement="floating" at="paywall" />

      {checkout && (
        <Sheet label={P.payTitle} onClose={() => setCheckout(false)}>
          <CheckoutBody
            plan={plan}
            stripeKey={STRIPE_KEY}
            email={st.email ?? ""}
            onClose={() => setCheckout(false)}
          />
        </Sheet>
      )}
    </Frame>
  );
}

function PlanList({
  plans,
  value,
  onChange,
  label,
}: {
  plans: PricePlan[];
  value: PlanId;
  onChange: (id: PlanId) => void;
  label: string;
}) {
  const P = COPY.paywall;
  return (
    <div className={p.plans} role="radiogroup" aria-labelledby={label}>
      {plans.map((pl) => {
        const on = pl.id === value;
        const badge = pl.id === POPULAR ? P.popular : pl.bestValue ? P.bestValue : null;
        return (
          <button
            key={pl.id}
            type="button"
            role="radio"
            aria-checked={on}
            className={cx(p.plan, on && p.planOn)}
            onClick={() => onChange(pl.id)}
          >
            <span className={p.radio}>
              <i />
            </span>
            <span className={p.planMain}>
              <span className={p.planName}>
                {pl.name}
                {badge && <span className={p.best}>{badge}</span>}
              </span>
              <span className={p.price}>
                {pl.strikeAmount && (
                  <>
                    <s>{money(pl.strikeAmount)}</s>{" "}
                  </>
                )}
                <strong>{money(pl.introAmount)}</strong> {pl.introLabel}
              </span>
              <span className={p.then}>
                {fill(P.then, { price: money(pl.renewAmount), period: pl.renewLabel })}
              </span>
            </span>
            <span className={p.perDay}>
              <b>{money(pl.perDay)}</b>
              <span>{P.perDay}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <div className={cx(ui.card, p.faq)}>
      {COPY.paywall.faq.map(([q, ans], i) => (
        <div key={q} className={p.faqItem}>
          <button
            type="button"
            className={p.faqQ}
            aria-expanded={open === i}
            onClick={() => setOpen(open === i ? -1 : i)}
          >
            {q}
            <Icon name="chevronDown" size={18} stroke={2.2} color="#52525B" />
          </button>
          {open === i && <p className={p.faqA}>{ans}</p>}
        </div>
      ))}
    </div>
  );
}

/** Reviews block. While the reviews are drafts it renders only where `show` is true (DEMO_TOOLS). */
export function DraftReviews({ show }: { show: boolean }) {
  const P = COPY.paywall;
  if (!show) return null;
  return (
    <section className={cx(p.sectionWide, p.gap12)} aria-labelledby="v1-proof">
      <h2 className={p.h2} id="v1-proof">
        {P.proofTitle}
      </h2>
      <p className={v.proofStrip}>
        <span>{P.rating}</span>
        <span>{P.users}</span>
      </p>
      <div className={v.reviews}>
        {P.reviews.map(([text, who], i) => (
          <figure key={i} className={cx(ui.card, v.review)}>
            <span className={v.stars} aria-label="5 out of 5 stars">
              ★★★★★
            </span>
            <blockquote>{text}</blockquote>
            <figcaption>{who}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

const ROTATE_MS = 4500;

/** "Your plan: <goal>": three tabs (daily plan, progress, community) that rotate until the visitor picks one. */
export function PlanShowcase({
  goal,
  period,
  minutes,
}: {
  goal: string;
  period: string;
  minutes: string;
}) {
  const Y = COPY.paywall.yourPlan;
  const [tab, setTab] = useState(0);
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => setTab((x) => (x + 1) % Y.tabs.length), ROTATE_MS);
    return () => clearInterval(t);
  }, [auto, Y.tabs.length]);
  const id = Y.tabs[tab].id;
  return (
    <section className={cx(ui.card, v.plan)} aria-labelledby="v1-yourplan">
      <h2 className={v.planTitle} id="v1-yourplan">
        {Y.title} <span>{goal}</span>
      </h2>
      <p className={v.planSub}>{fill(Y.sub, { period })}</p>
      <div className={v.planTabs} role="tablist" aria-label={Y.title}>
        {Y.tabs.map((t, i) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`v1-tab-${t.id}`}
            aria-selected={i === tab}
            aria-controls="v1-tabpanel"
            className={cx(v.planTab, i === tab && v.planTabOn)}
            onClick={() => {
              setAuto(false);
              setTab(i);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {/* Keyed by tab so each panel's animation replays when it comes round again. */}
      <div
        key={id}
        id="v1-tabpanel"
        role="tabpanel"
        aria-labelledby={`v1-tab-${id}`}
        className={v.planPanel}
      >
        {id === "daily" && (
          <div className={v.daily}>
            <span className={v.dailyHead}>
              <b>{Y.daily.day}</b>
              <span>{fill(Y.daily.meta, { min: minutes })}</span>
            </span>
            {Y.daily.drills.map((d, i) => (
              <span key={d} className={v.drillRow} style={{ animationDelay: `${200 + i * 450}ms` }}>
                <span className={v.drillCheck} style={{ animationDelay: `${500 + i * 450}ms` }}>
                  <Icon name="check" size={12} stroke={3.2} />
                </span>
                {d}
              </span>
            ))}
            <span className={v.dailyStart}>{Y.daily.start}</span>
          </div>
        )}
        {id === "progress" && (
          <figure className={v.progress}>
            <div className={v.bars}>
              {Y.progress.values.map((n, i) => (
                <span key={i} className={v.barCol}>
                  <b style={{ animationDelay: `${300 + i * 250}ms` }}>{n}</b>
                  <span
                    className={cx(v.bar, i === Y.progress.values.length - 1 && v.barLast)}
                    style={{ height: `${n}%`, animationDelay: `${i * 250}ms` }}
                  />
                  <small>{Y.progress.weeks[i]}</small>
                </span>
              ))}
            </div>
            <figcaption>{Y.progress.caption}</figcaption>
          </figure>
        )}
        {id === "community" && (
          <figure className={v.board}>
            <ol>
              {[Y.community.you, ...Y.community.others].map((name, i) => (
                <li
                  key={name}
                  className={cx(v.boardRow, i === 0 && v.boardYou)}
                  style={{ animationDelay: `${i === 0 ? 500 : i * 120}ms` }}
                >
                  <span className={v.boardRank}>{i + 1}</span>
                  <span className={v.boardName}>{name}</span>
                  <span className={v.boardScore}>
                    {Y.community.scores[i]} {Y.community.unit}
                  </span>
                </li>
              ))}
            </ol>
            <figcaption>{Y.community.caption}</figcaption>
          </figure>
        )}
      </div>
    </section>
  );
}

/** Checkout sheet body: Stripe's Payment Element when a publishable key is set, otherwise a short note. */
export function CheckoutBody({
  plan,
  stripeKey,
  email,
  onClose,
  track,
}: {
  plan: PricePlan;
  stripeKey: string | undefined;
  email: string;
  onClose: () => void;
  /** Analytics sender for the pay sheet (see StripePay); v1 / v2 leave it out. */
  track?: typeof trackV1;
}) {
  const P = COPY.paywall;
  // The Payment Element makes the sheet scroll on a phone, so the way out sits in a pinned
  // header rather than below the form.
  const head = (title: string) => (
    <div className={v.sheetHead}>
      <h2 className={v.sheetTitle}>{title}</h2>
      <button type="button" className={v.sheetClose} aria-label={P.close} onClick={onClose}>
        <Icon name="close" size={22} stroke={2.2} />
      </button>
    </div>
  );
  if (!stripeKey)
    return (
      <>
        {head(P.checkoutTitle)}
        <p className={cx(ui.body, v.sheetBody)}>
          <Rich text={fill(P.checkoutBody, { plan: plan.name, price: money(plan.introAmount) })} />
        </p>
      </>
    );
  return (
    <>
      {head(P.payTitle)}
      <p className={cx(ui.small, v.payPlan)}>
        {plan.name} · <b>{money(plan.introAmount)}</b> {plan.introLabel}
      </p>
      <StripePay stripeKey={stripeKey} plan={plan} email={email} track={track} />
    </>
  );
}
