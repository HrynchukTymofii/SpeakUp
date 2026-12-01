"use client";

import { usePlans } from "../plans";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { NowGoal } from "@/components/funnel/NowGoal";
import { Icon } from "@/components/ui/Icon";
import { Img, PrimaryButton, Rich, Sheet, cx, fill, obj, ui } from "@/components/ui/ui";
import { LEGAL_LINE, SUPPORT_EMAIL } from "@/config/funnel";
import { money } from "@/lib/handoff";
import { fmt } from "@/lib/quiz/logic";
import { services, type PlanId, type PricePlan } from "@/services";
import { ARCHETYPES, COPY, MOMENTS } from "../content";
import { archetype, momentDate } from "../logic";
import { timerShown } from "../page";
import { TIMER_MS, updateV1 } from "../state";
import { Frame, type V1Props } from "./parts";
import { goalLabel, nowGoalAnswers, nowLabel } from "./Special";
import p from "@/app/plan/paywall.module.css";
import v from "./v1.module.css";

/** Spec §4.31: the 4-week plan is "Most popular" and preselected. */
const POPULAR: PlanId = "w4";

/** Discount prices until the timer ends; then the real full price (spec: "This must be real, not fake"). */
function priced(plans: PricePlan[], expired: boolean): PricePlan[] {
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

function useCountdown(endsAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return endsAt ? Math.max(0, endsAt - now) : TIMER_MS;
}

/** Whether the page is scrolled far enough to show the timer; null until mounted (no window on the server). */
function useScrolled(): boolean | null {
  const [shown, setShown] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () => setShown(timerShown(window.scrollY));
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);
  return shown;
}

const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** 31 · Paywall: timer bar on scroll, recap, Now → Goal, plans + CTA, proof, what's inside, science, guarantee, FAQ, again. */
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
    services.tracking.event("v1_paywall_viewed", { plan: st.planId ?? POPULAR });
    // Once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (expired) services.tracking.event("v1_timer_expired");
  }, [expired]);

  const md = momentDate(a);
  const moment = MOMENTS.find((m) => m.v === a.big_moment);
  const recap: [string, string][] = [
    [P.recap.moment, md && moment ? `${moment.t} · ${fmt(md)}` : P.noMoment],
    [P.recap.profile, ARCHETYPES[archetype(a)].name],
    [P.recap.focus, goalLabel(a)],
    [P.recap.daily, fill(P.minutes, { min: a.minutes_per_day ?? "10" })],
  ];
  const choose = (id: PlanId) => {
    updateV1((s) => ({ ...s, planId: id }));
    services.tracking.event("v1_plan_selected", { plan: id });
  };
  const open = (from: string) => {
    services.tracking.event("v1_checkout_started", {
      from,
      plan: plan.id,
      price: plan.introAmount,
    });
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

      <NowGoal
        answers={nowGoalAnswers(a)}
        now={nowLabel(a)}
        goal={goalLabel(a)}
        compact
        className={p.nowGoal}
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
              <span className={v.stars} aria-hidden="true">
                ★★★★★
              </span>
              <blockquote>{text}</blockquote>
              <figcaption>{who}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className={cx(p.sectionWide, p.gap14)} aria-labelledby="v1-inside">
        <h2 className={p.h2} id="v1-inside">
          {P.insideTitle}
        </h2>
        <div className={cx(p.slideCard, p.sessionCard, v.insideCard)}>
          <span className={cx(ui.label, p.slideLabel)}>Today’s session</span>
          <span className={p.sessionHead}>
            <span>{P.inside.day}</span>
            <span>{fill(P.inside.meta, { min: a.minutes_per_day ?? "10" })}</span>
          </span>
          {P.inside.drills.map((d, i) => (
            <span
              key={d}
              className={cx(p.drill, v.drillIn)}
              style={{ animationDelay: `${i * 400}ms` }}
            >
              <span />
              {d}
            </span>
          ))}
          <span className={p.start}>Start</span>
        </div>
      </section>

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

      {checkout && (
        <Sheet label={P.checkoutTitle} onClose={() => setCheckout(false)}>
          <h2 className={v.sheetTitle}>{P.checkoutTitle}</h2>
          <p className={cx(ui.body, v.sheetBody)}>
            <Rich
              text={fill(P.checkoutBody, { plan: plan.name, price: money(plan.introAmount) })}
            />
          </p>
          <PrimaryButton autoFocus onClick={() => setCheckout(false)}>
            {P.close}
          </PrimaryButton>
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
